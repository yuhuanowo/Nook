import { z } from "zod";
import { reverseGeocode } from "@/lib/geo/reverse";

const query = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) });

/** The place name for your location (shown on the weather widget and in settings). Data: © OpenStreetMap contributors. */
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const q = query.safeParse({ lat: sp.get("lat"), lon: sp.get("lon") });
  if (!q.success || !sp.get("lat") || !sp.get("lon")) return Response.json({ error: "invalid lat/lon" }, { status: 400 });
  return Response.json({ name: await reverseGeocode(q.data.lat, q.data.lon) }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
