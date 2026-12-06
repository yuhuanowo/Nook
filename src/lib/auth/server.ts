import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getServerDb } from "@/lib/db/server";
import * as schema from "@/lib/db/schema";

// NOTE: passkey is not part of better-auth 1.7 core (it lives in the separate
// `@better-auth/passkey` package, not installed) so it is intentionally off.

export function socialProviders() {
  const p: Record<string, { clientId: string; clientSecret: string }> = {};
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } =
    process.env;
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET)
    p.google = { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET };
  if (GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET)
    p.github = { clientId: GITHUB_CLIENT_ID, clientSecret: GITHUB_CLIENT_SECRET };
  return p;
}

function create() {
  const baseURL = process.env.BETTER_AUTH_URL;
  return betterAuth({
    baseURL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: baseURL ? [baseURL] : [],
    database: drizzleAdapter(getServerDb(), { provider: "pg", schema }),
    // email + password exists only for local development (NOOK_DEV_EMAIL_LOGIN=1, no OAuth apps needed);
    // production signs in with Google / GitHub
    emailAndPassword: { enabled: process.env.NOOK_DEV_EMAIL_LOGIN === "1" && process.env.NODE_ENV !== "production" },
    socialProviders: socialProviders(),
    plugins: [nextCookies()], // keep last
  });
}

type Auth = ReturnType<typeof create>;
let _auth: Auth | null = null;

/** Lazy so importing never requires DATABASE_URL at build time. */
export function getAuth(): Auth {
  return (_auth ??= create());
}
