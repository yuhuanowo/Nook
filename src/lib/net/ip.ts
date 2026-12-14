import { BlockList, isIP } from "node:net";

/*
 * Which addresses a server-side fetch may connect to: public unicast only. Everything is decided on parsed
 * addresses (never on the text), so alternative spellings (hex, mapped, zero-compressed) can't slip past.
 */

const v4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16],
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
] as const)
  v4.addSubnet(net, bits, "ipv4");

/** The eight 16-bit groups of an IPv6 address (handles "::" and a dotted IPv4 tail), or null. */
export function groups6(addr: string): number[] | null {
  let s = addr.toLowerCase();
  if (s.includes("%") || isIP(s) !== 6) return null;
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) {
    const p = dotted[1].split(".").map(Number);
    s = s.slice(0, -dotted[1].length) + (((p[0] << 8) | p[1]).toString(16) + ":" + ((p[2] << 8) | p[3]).toString(16));
  }
  const [head, tail, extra] = s.split("::");
  if (extra !== undefined) return null;
  const a = head ? head.split(":") : [];
  const b = tail === undefined ? [] : tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - a.length - b.length;
  if (fill < 0 || (tail === undefined && a.length !== 8)) return null;
  const all = [...a, ...Array(fill).fill("0"), ...b].map((g) => parseInt(g, 16));
  return all.length === 8 && all.every((n) => n >= 0 && n <= 0xffff) ? all : null;
}

const dotted4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

/** Is this literal address one a public server could have? false for anything unparseable. */
export function isPublicIp(addr: string): boolean {
  const kind = isIP(addr);
  if (kind === 4) return !v4.check(addr, "ipv4");
  if (kind !== 6) return false;
  const g = groups6(addr);
  if (!g) return false;
  // IPv4 inside IPv6: mapped (::ffff:a.b.c.d) is judged as that IPv4 address
  if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return !v4.check(dotted4(g[6], g[7]), "ipv4");
  // only global unicast 2000::/3 is ever public; this drops ::, ::1, ULA, link-local, site-local, multicast, NAT64 (64:ff9b::/96), IPv4-compatible
  if ((g[0] & 0xe000) !== 0x2000) return false;
  if (g[0] === 0x2001 && (g[1] < 0x200 || g[1] === 0xdb8)) return false; // 2001::/23 (Teredo, benchmarking, ORCHID…), documentation
  if (g[0] === 0x2002) return false; // 6to4 wraps an IPv4 address, tunnels into whatever it names
  if (g[0] === 0x3fff && g[1] < 0x1000) return false; // documentation (3fff::/20)
  return true;
}
