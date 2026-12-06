/**
 * Which sign-in methods this deployment offers, read from the environment.
 * Built-in: Google, GitHub, Discord. Plus any OpenID Connect provider
 * (Keycloak, Authentik, Auth0, Microsoft, LINE, a school's SSO…) via OIDC_*.
 * Callback URL for each: $BETTER_AUTH_URL/api/auth/callback/<id>
 */

export interface ProviderInfo {
  id: string;
  name: string;
  kind: "google" | "github" | "discord" | "oidc";
}

type Creds = { clientId: string; clientSecret: string };

export function builtinProviders(): Record<"google" | "github" | "discord", Creds | undefined> {
  const e = process.env;
  const pair = (id?: string, secret?: string) => (id && secret ? { clientId: id, clientSecret: secret } : undefined);
  return {
    google: pair(e.GOOGLE_CLIENT_ID, e.GOOGLE_CLIENT_SECRET),
    github: pair(e.GITHUB_CLIENT_ID, e.GITHUB_CLIENT_SECRET),
    discord: pair(e.DISCORD_CLIENT_ID, e.DISCORD_CLIENT_SECRET),
  };
}

export function oidcProvider() {
  const e = process.env;
  const discoveryUrl =
    e.OIDC_DISCOVERY_URL || (e.OIDC_ISSUER ? `${e.OIDC_ISSUER.replace(/\/$/, "")}/.well-known/openid-configuration` : "");
  if (!discoveryUrl || !e.OIDC_CLIENT_ID || !e.OIDC_CLIENT_SECRET) return null;
  return {
    providerId: e.OIDC_PROVIDER_ID || "oidc",
    name: e.OIDC_NAME || "SSO",
    discoveryUrl,
    clientId: e.OIDC_CLIENT_ID,
    clientSecret: e.OIDC_CLIENT_SECRET,
    scopes: (e.OIDC_SCOPES || "openid profile email").split(/[\s,]+/).filter(Boolean),
    pkce: true,
  };
}

const NAMES = { google: "Google", github: "GitHub", discord: "Discord" } as const;

export function listProviders(): ProviderInfo[] {
  const out: ProviderInfo[] = [];
  for (const [id, creds] of Object.entries(builtinProviders()))
    if (creds) out.push({ id, name: NAMES[id as keyof typeof NAMES], kind: id as ProviderInfo["kind"] });
  const o = oidcProvider();
  if (o) out.push({ id: o.providerId, name: o.name, kind: "oidc" });
  return out;
}

/** Google / GitHub / Discord without credentials in the environment. */
export function missingProviders(): ProviderInfo[] {
  return Object.entries(builtinProviders())
    .filter(([, c]) => !c)
    .map(([id]) => ({ id, name: NAMES[id as keyof typeof NAMES], kind: id as ProviderInfo["kind"] }));
}

/** Email + password sign-in (on unless NOOK_EMAIL_LOGIN=0). */
export const emailLoginEnabled = () => process.env.NOOK_EMAIL_LOGIN !== "0";
