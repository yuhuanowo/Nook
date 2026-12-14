import { isIP } from "node:net";

/*
 * The address a request came from. Node route handlers don't see the socket, only headers, and X-Forwarded-For is
 * whatever the client wrote plus what each proxy appended. So it is trusted only as far as the deployment says:
 * NOOK_TRUSTED_PROXY = how many reverse proxies sit in front (default 1: Dokploy/Traefik, nginx, Caddy, a platform
 * router). The client is the entry that many places from the right (the one the first proxy saw); anything the client
 * put to the left of it is ignored. 0 = no proxy in front: the header is not trusted at all.
 */

export function trustedHops(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.NOOK_TRUSTED_PROXY ?? "1");
  return Number.isInteger(n) && n >= 0 && n <= 10 ? n : 1;
}

/** An IPv6 address is a whole /64 to its owner, so one address can't be rotated for a fresh budget. */
function bucket(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  return ip.toLowerCase().split(":").slice(0, 4).join(":") + "::/64";
}

function clean(raw: string): string | null {
  let s = raw.trim();
  const br = /^\[([^\]]+)\](?::\d+)?$/.exec(s);
  if (br) s = br[1];
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(":"));
  return isIP(s) ? s : null;
}

export function clientIp(req: Request, env: Record<string, string | undefined> = process.env): string {
  const hops = trustedHops(env);
  if (hops === 0) return "unknown";
  const list = (req.headers.get("x-forwarded-for") ?? "").split(",").filter((x) => x.trim());
  if (!list.length) return "unknown";
  const ip = clean(list[Math.max(0, list.length - hops)]);
  return ip ? bucket(ip) : "unknown";
}
