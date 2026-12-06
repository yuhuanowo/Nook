import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { builtinProviders, oidcProvider } from "./providers";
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
    // email + password exists only for local development (NOOK_DEV_EMAIL_LOGIN=1, no OAuth apps needed);
    // production signs in with Google / GitHub / Discord / OIDC (see ./providers.ts)
    emailAndPassword: { enabled: process.env.NOOK_DEV_EMAIL_LOGIN === "1" && process.env.NODE_ENV !== "production" },
    socialProviders: Object.fromEntries(Object.entries(builtinProviders()).filter(([, c]) => c)),
    // one person, several ways in: signing in with another provider that reports
    // the same verified email joins the existing account instead of making a second one
    account: { accountLinking: { enabled: true, trustedProviders: ["google", "github", "discord"] } },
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
