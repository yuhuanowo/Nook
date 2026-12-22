import { z } from "zod";
import { ipLimit } from "@/lib/http/ip-limit";
import { searchPlaces } from "@/lib/geo/search";

const query = z.string().trim().min(1).max(80);
// a person types a city now and then; a class shares one address
const limit = ipLimit(60, 60_000);

/** Cities for the weather location (Settings → 場景與天氣). Data: Open-Meteo geocoding (GeoNames). */
export async function GET(request: Request) {
  const limited = await limit(request);
  if (limited) return limited;
  const q = query.safeParse(new URL(request.url).searchParams.get("q") ?? "");
  if (!q.success) return Response.json({ error: "q is 1–80 characters" }, { status: 400 });
  try {
    return Response.json({ results: await searchPlaces(q.data) }, { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch (e) {
    console.warn("[nook] place search failed:", e instanceof Error ? e.message : e);
    return Response.json({ error: "unavailable" }, { status: 502 });
  }
}
