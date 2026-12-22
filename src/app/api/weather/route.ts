import { z } from "zod";
import { ipLimit } from "@/lib/http/ip-limit";
import { getWeather } from "../../../lib/weather/get";

const query = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

const limit = ipLimit(120, 60_000);

export async function GET(request: Request) {
  const limited = await limit(request);
  if (limited) return limited;
  const sp = new URL(request.url).searchParams;
  const parsed = query.safeParse({ lat: sp.get("lat"), lon: sp.get("lon") });
  if (!parsed.success || sp.get("lat") === "" || sp.get("lon") === "") {
    return Response.json({ error: "invalid lat/lon" }, { status: 400 });
  }
  const weather = await getWeather(parsed.data.lat, parsed.data.lon);
  return Response.json(weather, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
  });
}
