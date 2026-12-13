import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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
 * The same guard for any server a person types in (a CalDAV server, their own model gateway):
 * https only and no private addresses, unless NOOK_CALDAV_ALLOW_PRIVATE=1 (development only).
 */
export async function checkPublicUrl(raw: string, what = "伺服器"): Promise<string> {
  const url = await checkCalDavUrl(raw).catch((e: Error) => {
    throw new Error(e.message.replace("行事曆伺服器", what));
  });
  return url;
}

export async function checkCalDavUrl(raw: string): Promise<string> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("網址格式不對");
  }
  const allowPrivate = process.env.NOOK_CALDAV_ALLOW_PRIVATE === "1";
  if (u.protocol !== "https:" && !(allowPrivate && u.protocol === "http:")) throw new Error("行事曆伺服器要用 https://");
  if (u.username || u.password) throw new Error("帳號密碼請填在下面的欄位，不要放在網址裡");
  if (!allowPrivate) {
    const host = u.hostname.replace(/^\[|\]$/g, "");
    const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
    if (!addrs.length) throw new Error("找不到這個伺服器");
    if (addrs.some((a) => PRIVATE.some((r) => r.test(a)))) throw new Error("不能連到內部網路的位址");
  }
  return u.href;
}
