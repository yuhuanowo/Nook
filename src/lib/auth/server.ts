import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { admin } from "better-auth/plugins/admin";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { getSiteSettings } from "@/lib/admin/site-settings";
import { adminEmails } from "@/app/admin/_auth";
import { builtinProviders, emailLoginEnabled, oidcProvider } from "./providers";
import { getServerDb } from "@/lib/db/server";
import * as schema from "@/lib/db/schema";

// NOTE: passkey is not part of better-auth 1.7 core (it lives in the separate
// `@better-auth/passkey` package, not installed) so it is intentionally off.

function create() {
  const baseURL = process.env.BETTER_AUTH_URL;
  const oidc = oidcProvider();
  return betterAuth({
    baseURL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: baseURL ? [baseURL] : [],
    database: drizzleAdapter(getServerDb(), { provider: "pg", schema }),
    // email + password is always there (NOOK_EMAIL_LOGIN=0 turns it off), so an account
    // works even before any OAuth app is set up; Google / GitHub / Discord / OIDC join it (./providers.ts)
    emailAndPassword: { enabled: emailLoginEnabled(), minPasswordLength: 8, autoSignIn: true },
    socialProviders: Object.fromEntries(
      Object.entries(builtinProviders())
        .filter(([, c]) => c)
        // Google: ask for a refresh token, so calendar sync keeps working after the first hour
        .map(([id, c]) => [id, id === "google" ? { ...c, accessType: "offline", prompt: "select_account consent" } : c]),
    ),
    // one person, several ways in: signing in with another provider that reports
    // the same verified email joins the existing account instead of making a second one
    account: {
      accountLinking: { enabled: true, trustedProviders: ["google", "github", "discord"] },
      // the OAuth state rides in an encrypted, signed cookie instead of a one-use database row:
      // a callback that reaches the server twice (proxy retry, a double request) no longer fails
      // with "State mismatch: verification not found"
      storeStateStrategy: "cookie",
    },
    // people can leave: the account and everything synced under it go (rows cascade on user id)
    user: { deleteUser: { enabled: true } },
    // /admin → 網站設定: closing registration or email sign-in takes effect without a redeploy
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const p = ctx.path;
        if (p !== "/sign-up/email" && p !== "/sign-in/email") return;
        const s = await getSiteSettings();
        if (!s.emailLogin) throw new APIError("FORBIDDEN", { message: "目前不開放用 Email 登入", code: "EMAIL_LOGIN_CLOSED" });
        if (p === "/sign-up/email" && !s.registrationOpen) throw new APIError("FORBIDDEN", { message: "目前不開放註冊", code: "REGISTRATION_CLOSED" });
      }),
    },
    // registration closed also stops a first sign-in with Google / GitHub… from creating an account (admins excepted)
    databaseHooks: {
      user: {
        create: {
          before: async (u) => {
            if (!(await getSiteSettings()).registrationOpen && !adminEmails().includes(String(u.email).toLowerCase()))
              throw new APIError("FORBIDDEN", { message: "目前不開放註冊", code: "REGISTRATION_CLOSED" });
          },
        },
      },
    },
    plugins: [
      // roles and bans (a banned account can't sign in; its sessions are revoked when banned in /admin)
      admin({ bannedUserMessage: "這個帳號已被停用。如果覺得是誤會，請聯絡網站管理者。" }),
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
