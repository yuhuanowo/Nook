import { z } from "zod";
import { ipLimit } from "@/lib/http/ip-limit";
import { reverseGeocode } from "@/lib/geo/reverse";

const query = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) });

/** The place name for your location (shown on the weather widget and in settings). Data: © OpenStreetMap contributors. */
// the place-name service allows about one request a second for the whole site, so each address gets a few a minute
const limit = ipLimit(20, 60_000);

export async function GET(request: Request) {
  const limited = await limit(request);
  if (limited) return limited;
  const sp = new URL(request.url).searchParams;
  const q = query.safeParse({ lat: sp.get("lat"), lon: sp.get("lon") });
  if (!q.success || !sp.get("lat") || !sp.get("lon")) return Response.json({ error: "invalid lat/lon" }, { status: 400 });
  return Response.json({ name: await reverseGeocode(q.data.lat, q.data.lon) }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
