import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

const schema = z.object({
  address: z
    .object({
      city: z.string().optional(),
      town: z.string().optional(),
      village: z.string().optional(),
      county: z.string().optional(),
      state: z.string().optional(),
      suburb: z.string().optional(),
      city_district: z.string().optional(),
      district: z.string().optional(),
      country: z.string().optional(),
    })
    .partial(),
});

/**
 * A short place name for coordinates, in Traditional Chinese where available:
 * "桃園市中壢區", "Tokyo Shinjuku". Pure (tested).
 */
export function placeName(body: unknown): string | null {
  const p = schema.safeParse(body);
  if (!p.success) return null;
  const a = p.data.address;
  const big = a.city ?? a.county ?? a.state ?? a.town ?? a.village;
  // the district people name (Taiwan puts 區 in "town", the 里 below it in "suburb")
  const small = a.city_district ?? a.district ?? [a.town, a.suburb, a.village].find((x) => x && x !== big);
  if (!big && !small) return a.country ?? null;
  const parts = [big, small].filter((x, i, l): x is string => !!x && l.indexOf(x) === i);
  // CJK names join without a space ("桃園市中壢區"); others with one
  // i18n: keep (a Unicode range for CJK text, not UI text)
  return /[぀-鿿]/.test(parts.join("")) ? parts.join("") : parts.join(" ");
}

/** Nominatim asks apps to identify themselves: this deployment's own address when it has one, a generic name otherwise. */
export function userAgent(env: Record<string, string | undefined> = process.env): string {
  const own = env.BETTER_AUTH_URL || env.NEXT_PUBLIC_APP_URL;
  try {
    const u = own ? new URL(own) : null;
    if (u && !/^(localhost|127\.|\[::1\])/.test(u.hostname)) return `Nook study room (${u.origin})`;
  } catch {
    /* not a URL: generic */
  }
  return "Nook study room (self-hosted)";
}

/**
 * Reverse geocoding through OpenStreetMap's Nominatim, from the server, cached per
 * ~1 km cell for a week (their usage policy: identify the app, stay light, cache).
 */
export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  // a failure is thrown past the cache and caught here: kept, one busy moment cost the place its name for a week
  return cached(Math.round(lat * 100) / 100, Math.round(lon * 100) / 100).catch(() => null);
}

async function cached(lat: number, lon: number): Promise<string | null> {
  "use cache";
  cacheLife({ stale: 86_400, revalidate: 604_800, expire: 2_592_000 });
  cacheTag("geo", `geo:${lat},${lon}`);
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=14&accept-language=zh-TW,zh,en`, {
    headers: { "user-agent": userAgent() },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`reverse geocoding: ${r.status}`);
  return placeName(await r.json());
}
