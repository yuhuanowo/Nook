import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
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
    plugins: [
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
