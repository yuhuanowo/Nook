import { BlockList, isIP } from "node:net";
import { isPublicIp } from "@/lib/net/ip";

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

/** the address of one of Cloudflare's edge servers (published ranges): a request seen as coming from one has no visitor in it */
const edge = new BlockList();
for (const [n, b] of [
  ["173.245.48.0", 20],
  ["103.21.244.0", 22],
  ["103.22.200.0", 22],
  ["103.31.4.0", 22],
  ["141.101.64.0", 18],
  ["108.162.192.0", 18],
  ["190.93.240.0", 20],
  ["188.114.96.0", 20],
  ["197.234.240.0", 22],
  ["198.41.128.0", 17],
  ["162.158.0.0", 15],
  ["104.16.0.0", 13],
  ["104.24.0.0", 14],
  ["172.64.0.0", 13],
  ["131.0.72.0", 22],
] as const)
  edge.addSubnet(n, b, "ipv4");
for (const [n, b] of [
  ["2400:cb00::", 32],
  ["2606:4700::", 32],
  ["2803:f800::", 32],
  ["2405:b500::", 32],
  ["2405:8100::", 32],
  ["2a06:98c0::", 29],
  ["2c0f:f248::", 32],
] as const)
  edge.addSubnet(n, b, "ipv6");

/** How much higher the ceiling is for an address that stands for many people (an unknown one, a proxy's own). */
export const SHARED_SCALE = 50;

const g = globalThis as { __nookIpWarned?: boolean };

export interface ClientBucket {
  /** what limits are counted under */
  key: string;
  /** 1 for one person; SHARED_SCALE when the address is a proxy's or unknown, so one bucket can't lock everyone out */
  scale: number;
}

/**
 * Who a request is, for limits. NOOK_CLIENT_IP_HEADER names one header the front proxy sets to the visitor's address
 * (cf-connecting-ip behind Cloudflare, x-real-ip…): it is used alone, and only safe when the app can't be reached
 * except through that proxy. Otherwise X-Forwarded-For with NOOK_TRUSTED_PROXY hops.
 */
export function clientBucket(req: Request, env: Record<string, string | undefined> = process.env): ClientBucket {
  const header = env.NOOK_CLIENT_IP_HEADER?.trim().toLowerCase();
  let ip: string | null = null;
  if (header) {
    ip = clean((req.headers.get(header) ?? "").split(",")[0] ?? "");
  } else {
    if (!g.__nookIpWarned && req.headers.get("cf-connecting-ip")) {
      g.__nookIpWarned = true;
      console.warn(
        "[nook] requests arrive through Cloudflare but NOOK_CLIENT_IP_HEADER is not set: per-address limits see Cloudflare's addresses, not visitors. Set NOOK_CLIENT_IP_HEADER=cf-connecting-ip (and only allow Cloudflare to reach the origin).",
      );
    }
    const hops = trustedHops(env);
    const list = hops === 0 ? [] : (req.headers.get("x-forwarded-for") ?? "").split(",").filter((x) => x.trim());
    ip = list.length ? clean(list[Math.max(0, list.length - hops)]) : null;
  }
  if (!ip) return { key: "unknown", scale: SHARED_SCALE };
  // without a header naming the visitor, a private or Cloudflare address is the proxy in front, not a person
  const shared = !isPublicIp(ip) || (!header && edge.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4"));
  return { key: bucket(ip), scale: shared ? SHARED_SCALE : 1 };
}

/** The bucket's key alone (see clientBucket for the ceiling that goes with it). */
export const clientIp = (req: Request, env: Record<string, string | undefined> = process.env): string => clientBucket(req, env).key;
