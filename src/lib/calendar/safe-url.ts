import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { apiMessage } from "@/i18n/errors";

/**
 * A guard refusal: `key` is a path in the `api` catalogue (errorText() renders it in the request's language). The message is the
 * Chinese text, for logs and for lib callers that only need a string.
 */
export class UrlError extends Error {
  readonly key: string;
  readonly values?: Record<string, string | number>;
  constructor(key: string, values?: Record<string, string | number>) {
    super(apiMessage("zh-TW", key, values));
    this.key = key;
    this.values = values;
  }
}

/** Whose address is being checked, for the https message (the noun in the catalogue). */
export type UrlWhat = "server" | "gateway" | "page";

/**
 * A CalDAV server URL is typed by the user and fetched by our server, so it must
 * not reach inside our network (SSRF): https only, and the host must not resolve
 * to a private, loopback or link-local address. NOOK_CALDAV_ALLOW_PRIVATE=1
 * (development, self-hosted Radicale on the same box) lifts both rules.
 */
const PRIVATE = [
  /^10\./,
  /^127\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^::1$/,
  /^::$/,
  /^f[cd][0-9a-f]{2}:/i,
  /^fe[89ab][0-9a-f]:/i,
  /^::ffff:(10|127|169\.254|192\.168)\./i,
];

/**
 * The same guard for any server a person types in (a CalDAV server, their own model gateway, a web page):
 * https only and no private addresses, unless NOOK_CALDAV_ALLOW_PRIVATE=1 (development only).
 */
export async function checkPublicUrl(raw: string, what: UrlWhat = "server"): Promise<string> {
  return checkUrl(raw, what);
}

export async function checkCalDavUrl(raw: string): Promise<string> {
  return checkUrl(raw, "calendar");
}

async function checkUrl(raw: string, what: UrlWhat | "calendar"): Promise<string> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new UrlError("url.badFormat");
  }
  const allowPrivate = process.env.NOOK_CALDAV_ALLOW_PRIVATE === "1";
  if (u.protocol !== "https:" && !(allowPrivate && u.protocol === "http:")) throw new UrlError(`url.httpsOnly.${what}`);
  if (u.username || u.password) throw new UrlError("url.credentials");
  if (!allowPrivate) {
    const host = u.hostname.replace(/^\[|\]$/g, "");
    const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
    if (!addrs.length) throw new UrlError("url.notFound");
    if (addrs.some((a) => PRIVATE.some((r) => r.test(a)))) throw new UrlError("url.private");
  }
  return u.href;
}
