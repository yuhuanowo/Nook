import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { admin } from "better-auth/plugins/admin";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { eq } from "drizzle-orm";
import { getSiteSettings } from "@/lib/admin/site-settings";
import { isListedEmail } from "./admin";
import { dropPassword, unclaimUnverified } from "./unclaim";
import { signInFailed, signInLocked, withinLimit, refuseTooMany, sendResetMail, sendVerifyMail } from "./mail-flows";
import { mailEnabled } from "@/lib/mail";
import { apiMessage } from "@/i18n/errors";
import { requestLang } from "@/i18n/server";
import type { Lang } from "@/i18n/lang";
import { builtinProviders, emailLoginEnabled, oidcProvider } from "./providers";
import { getServerDb } from "@/lib/db/server";
import * as schema from "@/lib/db/schema";
import { logFailure } from "@/lib/log";

// NOTE: passkey is not part of better-auth 1.7 core (it lives in the separate
// `@better-auth/passkey` package, not installed) so it is intentionally off.

/** The language of the request that is being answered (the room's cookie, else Accept-Language). */
const langOf = (req: Request | undefined | null): Promise<Lang> => (req ? requestLang(req) : Promise.resolve("zh-TW" as Lang));

/** Refuse with a translated message; `code` is what the client can match on. */
async function refuse(req: Request | undefined | null, key: string, code: string): Promise<never> {
  throw new APIError("FORBIDDEN", { message: apiMessage(await langOf(req), key), code });
}

function create() {
  const baseURL = process.env.BETTER_AUTH_URL;
  const oidc = oidcProvider();
  const mail = mailEnabled();
  return betterAuth({
    baseURL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: baseURL ? [baseURL] : [],
    database: drizzleAdapter(getServerDb(), { provider: "pg", schema }),
    // email + password is always there (NOOK_EMAIL_LOGIN=0 turns it off), so an account
    // works even before any OAuth app is set up; Google / GitHub / Discord / OIDC join it (./providers.ts)
    // With mail (NOOK_SMTP_URL): "forgot password" links (one hour, single use; the sessions of whoever reset are all
    // signed out) and a verification mail at sign-up that nobody has to wait for. Without it neither exists; an
    // administrator hands over a reset link instead (/admin → Users).
    emailAndPassword: {
      enabled: emailLoginEnabled(),
      minPasswordLength: 8,
      autoSignIn: true,
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      ...(mail ? { sendResetPassword: sendResetMail } : {}),
    },
    emailVerification: mail
      ? {
          sendVerificationEmail: sendVerifyMail,
          sendOnSignUp: true,
          expiresIn: 86_400,
          autoSignInAfterVerification: true,
          // A listed admin address may be signed up with a password when mail works, but whoever typed it into the form
          // need not own it. The mail goes to the real owner; once it is confirmed the password that was chosen at sign-up
          // is dropped (and its sessions), so the owner ends up signed in and sets their own. Nothing is granted before the
          // confirmation (isAdmin needs a verified address).
          afterEmailVerification: async (u) => {
            if (isListedEmail(u.email)) await dropPassword(u.id);
          },
        }
      : undefined,
    // ours instead (mail-flows.ts withinLimit): this one keys on the first X-Forwarded-For entry, which a client can
    // set to anything, and behind a CDN it would put every visitor in one bucket
    rateLimit: { enabled: false },
    advanced: {
      // mail is sent after the answer: its speed must not tell whether an address has an account
      backgroundTasks: { handler: (p: Promise<unknown>) => void p.catch(logFailure("an auth background task (a mail, say)", "error")) },
    },
    socialProviders: Object.fromEntries(
      Object.entries(builtinProviders())
        .filter(([, c]) => c)
        // Google: ask for a refresh token, so calendar sync keeps working after the first hour
        .map(([id, c]) => [id, id === "google" ? { ...c, accessType: "offline", prompt: "select_account consent" } : c]),
    ),
    // one person, several ways in: signing in with another provider that reports the same verified email
    // joins the existing account instead of making a second one. No provider is trusted by name: its identity must
    // be verified. Nothing proves ownership of a password account's address, so such an account is joined too, but
    // then the password and sessions on it are dropped (./unclaim.ts) so whoever registered it first can't keep access.
    account: {
      accountLinking: { enabled: true, trustedProviders: [], requireLocalEmailVerified: false },
      // provider tokens (Google calendar) are sealed in the database; rows from before are sealed at start
      encryptOAuthTokens: true,
      // the OAuth state rides in an encrypted, signed cookie instead of a one-use database row:
      // a callback that reaches the server twice (proxy retry, a double request) no longer fails
      // with "State mismatch: verification not found"
      storeStateStrategy: "cookie",
    },
    // people can leave: the account and everything synced under it go (rows cascade on user id)
    user: {
      deleteUser: {
        enabled: true,
        // the companion's transcripts on disk go with the account (the database rows cascade)
        beforeDelete: async (u) => {
          const { purgeUserTranscripts } = await import("@/lib/agent/disk");
          await purgeUserTranscripts(u.id).catch(logFailure(`deleting the companion transcripts of deleted account ${u.id} (remove them by hand)`, "error"));
        },
      },
    },
    // the site settings (admin console): closing registration or email sign-in takes effect without a redeploy
    hooks: {
      // a wrong password counts against that address (signInLocked, in `before`); a right one doesn't
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return;
        const r = ctx.context.returned;
        if (r instanceof APIError && (r.statusCode === 401 || r.status === "UNAUTHORIZED")) signInFailed(String((ctx.body as { email?: unknown } | undefined)?.email ?? ""));
      }),
      before: createAuthMiddleware(async (ctx) => {
        const p = ctx.path;
        const body = ctx.body as { email?: unknown } | undefined;
        const addr = String(body?.email ?? "")
          .trim()
          .toLowerCase();
        // anyone can call these (each costs a mail, or is a password guess): a limit per address and per visitor
        if (p === "/request-password-reset" && !withinLimit("reset", addr, ctx.request)) return refuseTooMany(ctx.request);
        if (p === "/send-verification-email" && !withinLimit("verify", addr, ctx.request)) return refuseTooMany(ctx.request);
        if (p === "/sign-up/email" && !withinLimit("signUp", mail ? addr : "", ctx.request)) return refuseTooMany(ctx.request);
        if (p === "/sign-in/email" && (signInLocked(addr) || !withinLimit("signIn", "", ctx.request))) return refuseTooMany(ctx.request);
        if (p !== "/sign-up/email" && p !== "/sign-in/email" && p !== "/request-password-reset" && p !== "/reset-password") return;
        const s = await getSiteSettings();
        if (!s.emailLogin) return refuse(ctx.request, "auth.emailLoginClosed", "EMAIL_LOGIN_CLOSED");
        if (p === "/sign-in/email") {
          // the admin plugin refuses a banned account too, but with one fixed sentence; this answers in the person's language
          const email = String((ctx.body as { email?: unknown } | undefined)?.email ?? "")
            .trim()
            .toLowerCase();
          const [u] = email ? await getServerDb().select({ banned: schema.user.banned, until: schema.user.banExpires }).from(schema.user).where(eq(schema.user.email, email)) : [];
          if (u?.banned && (!u.until || u.until.getTime() > Date.now())) return refuse(ctx.request, "auth.banned", "BANNED_USER");
        }
        if (p === "/sign-up/email") {
          if (!s.registrationOpen) return refuse(ctx.request, "auth.registrationClosed", "REGISTRATION_CLOSED");
          if (!s.emailSignUp) return refuse(ctx.request, "auth.emailSignUpClosed", "EMAIL_SIGN_UP_CLOSED");
          // an admin address is claimed through a verified provider (or scripts/grant-admin.mjs), never by typing it into a form;
          // where mail works the form is open to it too, but it grants nothing until the address is confirmed (emailVerification above)
          if (!mail && isListedEmail(addr)) return refuse(ctx.request, "auth.adminEmailReserved", "ADMIN_EMAIL_RESERVED");
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // registration closed also stops a first sign-in with Google / GitHub… from creating an account; listed admins
          // are exempt only when the provider verified the address (a password sign-up never is)
          before: async (u, ctx) => {
            if (!(await getSiteSettings()).registrationOpen && !(u.emailVerified === true && isListedEmail(u.email))) await refuse(ctx?.request, "auth.registrationClosed", "REGISTRATION_CLOSED");
          },
        },
      },
      account: {
        create: {
          before: async (a, ctx) => {
            if (a.providerId === "credential") return;
            const headers = ctx?.request?.headers ?? ctx?.headers;
            const me = headers
              ? await getAuth()
                  .api.getSession({ headers })
                  .catch(() => null)
              : null;
            await unclaimUnverified({ userId: String(a.userId), providerId: String(a.providerId) }, me?.user.id ?? null);
          },
        },
      },
    },
    plugins: [
      // roles and bans (a banned account can't sign in; its sessions are revoked when banned in /admin)
      admin({ bannedUserMessage: apiMessage("en", "auth.banned") }),
      ...(oidc ? [genericOAuth({ config: [oidc] })] : []),
      nextCookies(), // keep last
    ],
  });
}

type Auth = ReturnType<typeof create>;
let _auth: Auth | null = null;

/** Lazy so importing never requires DATABASE_URL at build time. */
export function getAuth(): Auth {
  return (_auth ??= create());
}
