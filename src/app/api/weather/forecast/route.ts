import { z } from "zod";
import { ipLimit } from "@/lib/http/ip-limit";
import { getForecast } from "@/lib/weather/forecast";

const query = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) });

/** Hourly (24 h) and daily (7 d) forecast for the weather widget. Data: Open-Meteo (CC BY 4.0). */
const limit = ipLimit(120, 60_000);

export async function GET(request: Request) {
  const limited = await limit(request);
  if (limited) return limited;
  const sp = new URL(request.url).searchParams;
  const q = query.safeParse({ lat: sp.get("lat"), lon: sp.get("lon") });
  if (!q.success || !sp.get("lat") || !sp.get("lon")) return Response.json({ error: "invalid lat/lon" }, { status: 400 });
  return Response.json(await getForecast(q.data.lat, q.data.lon), { headers: { "Cache-Control": "public, max-age=600, s-maxage=1800" } });
}
