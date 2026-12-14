import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPublicIp } from "./ip";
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

/** Whether private and loopback targets are allowed (development, a Radicale on the same box). */
export const allowPrivate = () => process.env.NOOK_CALDAV_ALLOW_PRIVATE === "1";

/**
 * The addresses a host name stands for, all of them public (throws url.private if any is not, so a
 * name can't mix a public and an internal record). Empty when it doesn't resolve.
 */
export async function resolvePublic(hostname: string): Promise<{ address: string; family: 4 | 6 }[]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  const lit = isIP(host);
  const found = lit ? [{ address: host, family: lit as 4 | 6 }] : ((await lookup(host, { all: true }).catch(() => [])) as { address: string; family: 4 | 6 }[]);
  if (found.some((a) => !isPublicIp(a.address))) throw new UrlError("url.private");
  return found;
}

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
  const lax = allowPrivate();
  if (u.protocol !== "https:" && !(lax && u.protocol === "http:")) throw new UrlError(`url.httpsOnly.${what}`);
  if (u.username || u.password) throw new UrlError("url.credentials");
  if (!lax) {
    const addrs = await resolvePublic(u.hostname);
    if (!addrs.length) throw new UrlError("url.notFound");
  }
  return u.href;
}
