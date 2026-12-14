/*
 * Cookies ride along on requests another site makes. For a cookie-authenticated request that changes things, the
 * browser's Origin header must be this site: the host the request was sent to (also what a reverse proxy forwards),
 * or the origin BETTER_AUTH_URL names. Works on localhost, 127.0.0.1 and LAN hosts in dev, since the page and the API
 * share whatever host the browser used.
 */

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
}

export function isCrossSite(req: { method: string; headers: Headers }, env: Record<string, string | undefined> = process.env): boolean {
  if (SAFE.has(req.method.toUpperCase())) return false;
  // no cookie, nothing to ride on
  if (!req.headers.get("cookie")) return false;
  const origin = req.headers.get("origin");
  if (!origin) {
    // scripts and old clients send no Origin; a browser that says "cross-site" is the one being used against us
    return req.headers.get("sec-fetch-site") === "cross-site";
  }
  const h = hostOf(origin);
  if (!h) return true; // "null" (sandboxed frames, redirects) is never us
  const mine = new Set<string>();
  const add = (v: string | null) => v?.split(",").forEach((x) => x.trim() && mine.add(x.trim().toLowerCase()));
  add(req.headers.get("host"));
  add(req.headers.get("x-forwarded-host"));
  if (env.BETTER_AUTH_URL) {
    const b = hostOf(env.BETTER_AUTH_URL);
    if (b) mine.add(b);
  }
  return !mine.has(h);
}
