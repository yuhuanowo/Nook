import { tr } from "@/i18n/translator";
/**
 * Spotify sign-in for full-track playback (Web Playback SDK, Premium only).
 * Authorization Code + PKCE straight from the browser: no client secret, and
 * the tokens never leave this device (localStorage).
 *
 * The Client ID is the listener's own (their Spotify developer app, synced with the account), else the site's
 * (SPOTIFY_CLIENT_ID / NEXT_PUBLIC_SPOTIFY_CLIENT_ID; only for the people its owner added). Redirect URI to register:
 *   <origin>/spotify-callback   (Spotify rejects "localhost": use http://127.0.0.1:3000 in dev)
 */

import { create } from "zustand";
import { pushAccountSetting } from "@/lib/account-settings";

/** Reactive "signed in to Spotify" so the UI updates without a reload. */
const SITE = "nook.spotify.site-client";
export const useSpotifyAuth = create<{ signedIn: boolean; site: string | null }>()(() => ({
  signedIn: typeof localStorage !== "undefined" && !!localStorage.getItem("nook.spotify.tokens"),
  // this site's own Spotify app, set on the server (SPOTIFY_CLIENT_ID) and read at runtime; the
  // last answer is kept so a return visit knows at once
  site: (typeof localStorage !== "undefined" && localStorage.getItem(SITE)) || null,
}));

/** Ask the server which Spotify app this site uses (once per visit). */
let askedSite = false;
export function loadSiteClientId() {
  if (askedSite || typeof window === "undefined") return;
  askedSite = true;
  fetch("/api/site-config")
    .then((r) => (r.ok ? (r.json() as Promise<{ spotifyClientId: string | null }>) : null))
    .then((j) => {
      if (!j) return;
      const id = j.spotifyClientId && /^[0-9a-f]{32}$/i.test(j.spotifyClientId) ? j.spotifyClientId : null;
      if (id) localStorage.setItem(SITE, id);
      else localStorage.removeItem(SITE);
      useSpotifyAuth.setState({ site: id });
    })
    .catch(() => {});
}
const siteId = () => process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID || useSpotifyAuth.getState().site || null;

// library scopes are for the ♥ button; older sign-ins without them still play (the heart asks to sign in again)
// playlist / recently-played scopes are for the music panel's Spotify tab (your playlists, what you played)
const SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-library-read",
  "user-library-modify",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-read-recently-played",
];
const TOKENS = "nook.spotify.tokens";
const VERIFIER = "nook.spotify.verifier";
const CLIENT = "nook.spotify.clientId";

interface Tokens {
  access: string;
  refresh: string;
  expires: number;
  clientId: string;
  /** what Spotify actually granted (space separated); missing on older sign-ins */
  scope?: string;
}

/*
 * Whose Spotify app signs you in. Your own comes first: a Spotify app in development mode lets in only the
 * people its owner adds by hand (5 at most since February 2026), so a site's app works for its owner's list and nobody else.
 * Bringing your own (free, a few minutes) makes you its developer: no list, no limit. The site's app is a
 * default for those its owner added.
 */
const ownId = () => (typeof localStorage !== "undefined" ? localStorage.getItem(CLIENT) : null) || null;
export function spotifyClientId(): string | null {
  return ownId() || siteId();
}
/** Where the Client ID comes from: one you brought, or this site's own app. */
export function spotifyClientIdSource(): "own" | "site" | null {
  if (ownId()) return "own";
  return siteId() ? "site" : null;
}
/** This site has a Spotify app of its own (usable only by the people its owner added to it). */
export const siteHasSpotifyApp = () => !!siteId();
export function clearOwnClientId() {
  localStorage.removeItem(CLIENT);
  pushAccountSetting({ spotifyClientId: null });
}
/** The account had a Client ID this device didn't: take it without pushing it back. */
export function adoptClientId(id: string) {
  if (/^[0-9a-f]{32}$/i.test(id)) localStorage.setItem(CLIENT, id);
}
/** Granted permissions this sign-in lacks (e.g. Liked Songs for older sign-ins). */
export function spotifyMissingScopes(): string[] {
  const t = load();
  if (!t) return [];
  const have = new Set((t.scope ?? "").split(" "));
  return t.scope ? SCOPES.filter((x) => !have.has(x)) : ["user-library-read", "user-library-modify"];
}
export function setOwnClientId(id: string) {
  const v = id.trim();
  if (/^[0-9a-f]{32}$/i.test(v)) {
    localStorage.setItem(CLIENT, v);
    pushAccountSetting({ spotifyClientId: v });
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

const LOOPBACK = new Set(["127.0.0.1", "[::1]"]);

/**
 * Where Spotify sign-in can run from here. Spotify only redirects to HTTPS
 * pages or the loopback IP, and PKCE needs crypto.subtle (secure contexts only).
 */
export function spotifyLoginPlace(): { ok: true } | { ok: false; hop?: string; why: string } {
  const h = location.hostname;
  if (location.protocol === "https:" || LOOPBACK.has(h)) {
    return isSecureContext && crypto.subtle ? { ok: true } : { ok: false, why: tr("music")("auth.noSecure") };
  }
  if (h === "localhost") return { ok: false, hop: location.href.replace("//localhost", "//127.0.0.1"), why: "Spotify 不接受 localhost，會改用 127.0.0.1 開啟同一個頁面。" };
  return {
    ok: false,
    why: tr("music")("auth.badHost", { host: h, port: location.port || 80 }),
  };
}

const HOP = "spotify_login";

/** After the localhost → 127.0.0.1 hop: keep the pasted Client ID and continue signing in. */
export function resumeSpotifyLoginAfterHop() {
  const q = new URLSearchParams(location.search);
  if (!q.has(HOP)) return;
  const id = q.get(HOP);
  if (id) setOwnClientId(id);
  q.delete(HOP);
  history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : "") + location.hash);
  void startSpotifyLogin();
}

export async function startSpotifyLogin(returnTo = location.pathname) {
  const clientId = spotifyClientId();
  if (!clientId) throw new Error(tr("music")("auth.noClientId"));
  const place = spotifyLoginPlace();
  if (!place.ok) {
    if (place.hop) {
      const u = new URL(place.hop);
      u.searchParams.set(HOP, process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID ? "" : clientId);
      location.href = u.toString();
      return;
    }
    throw new Error(place.why);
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
  const j = (await r.json()) as { access_token: string; refresh_token: string; expires_in: number; scope?: string };
  save({ access: j.access_token, refresh: j.refresh_token, expires: Date.now() + j.expires_in * 1000, clientId: saved.clientId, scope: j.scope });
  return { ok: true, returnTo };
}

function save(t: Tokens) {
  localStorage.setItem(TOKENS, JSON.stringify(t));
  useSpotifyAuth.setState({ signedIn: true });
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
  useSpotifyAuth.setState({ signedIn: false });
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
      const j = (await r.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
      save({ ...t, scope: j.scope ?? t.scope, access: j.access_token, refresh: j.refresh_token ?? t.refresh, expires: Date.now() + j.expires_in * 1000 });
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
