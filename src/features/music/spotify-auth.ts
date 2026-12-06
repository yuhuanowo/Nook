/**
 * Spotify sign-in for full-track playback (Web Playback SDK, Premium only).
 * Authorization Code + PKCE straight from the browser: no client secret, and
 * the tokens never leave this device (localStorage).
 *
 * The Client ID comes from NEXT_PUBLIC_SPOTIFY_CLIENT_ID, or one the listener
 * pastes in (their own Spotify developer app). Redirect URI to register:
 *   <origin>/spotify-callback   (Spotify rejects "localhost": use http://127.0.0.1:3000 in dev)
 */

const SCOPES = ["streaming", "user-read-email", "user-read-private", "user-read-playback-state", "user-modify-playback-state"];
const TOKENS = "nook.spotify.tokens";
const VERIFIER = "nook.spotify.verifier";
const CLIENT = "nook.spotify.clientId";

interface Tokens {
  access: string;
  refresh: string;
  expires: number;
  clientId: string;
}

export function spotifyClientId(): string | null {
  return process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID || (typeof localStorage !== "undefined" ? localStorage.getItem(CLIENT) : null) || null;
}
export function setOwnClientId(id: string) {
  const v = id.trim();
  if (/^[0-9a-f]{32}$/i.test(v)) {
    localStorage.setItem(CLIENT, v);
    return true;
  }
  return false;
}

export const redirectUri = () => `${location.origin}/spotify-callback`;

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export async function startSpotifyLogin(returnTo = location.pathname) {
  const clientId = spotifyClientId();
  if (!clientId) throw new Error("no-client-id");
  if (location.hostname === "localhost") {
    // Spotify refuses localhost redirect URIs; hop to the loopback IP first (same app, same port)
    location.href = location.href.replace("//localhost", "//127.0.0.1");
    return;
  }
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem(VERIFIER, JSON.stringify({ verifier, clientId, returnTo }));
  const q = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri(),
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope: SCOPES.join(" "),
  });
  location.href = `https://accounts.spotify.com/authorize?${q}`;
}

/** On /spotify-callback: trade the code for tokens. Returns where to go next. */
export async function finishSpotifyLogin(): Promise<{ ok: boolean; returnTo: string; error?: string }> {
  const p = new URLSearchParams(location.search);
  const saved = JSON.parse(sessionStorage.getItem(VERIFIER) ?? "null") as { verifier: string; clientId: string; returnTo: string } | null;
  sessionStorage.removeItem(VERIFIER);
  const returnTo = saved?.returnTo ?? "/";
  if (p.get("error")) return { ok: false, returnTo, error: p.get("error")! };
  const code = p.get("code");
  if (!code || !saved) return { ok: false, returnTo, error: "missing-code" };
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: saved.clientId, grant_type: "authorization_code", code, redirect_uri: redirectUri(), code_verifier: saved.verifier }),
  });
  if (!r.ok) return { ok: false, returnTo, error: `token-${r.status}` };
  const j = (await r.json()) as { access_token: string; refresh_token: string; expires_in: number };
  save({ access: j.access_token, refresh: j.refresh_token, expires: Date.now() + j.expires_in * 1000, clientId: saved.clientId });
  return { ok: true, returnTo };
}

function save(t: Tokens) {
  localStorage.setItem(TOKENS, JSON.stringify(t));
}
function load(): Tokens | null {
  try {
    return JSON.parse(localStorage.getItem(TOKENS) ?? "null") as Tokens | null;
  } catch {
    return null;
  }
}

export const spotifySignedIn = () => typeof localStorage !== "undefined" && !!load();

export function spotifySignOut() {
  localStorage.removeItem(TOKENS);
}

let refreshing: Promise<string | null> | null = null;

/** A valid access token, refreshing it (access tokens live one hour). */
export async function spotifyToken(): Promise<string | null> {
  const t = load();
  if (!t) return null;
  if (t.expires - Date.now() > 60_000) return t.access;
  return (refreshing ??= (async () => {
    try {
      const r = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: t.clientId }),
      });
      if (!r.ok) {
        if (r.status === 400) spotifySignOut();
        return null;
      }
      const j = (await r.json()) as { access_token: string; refresh_token?: string; expires_in: number };
      save({ ...t, access: j.access_token, refresh: j.refresh_token ?? t.refresh, expires: Date.now() + j.expires_in * 1000 });
      return j.access_token;
    } finally {
      refreshing = null;
    }
  })());
}

export async function spotifyApi(path: string, init: RequestInit = {}) {
  const token = await spotifyToken();
  if (!token) throw new Error("spotify-signed-out");
  return fetch(`https://api.spotify.com/v1${path}`, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" } });
}
