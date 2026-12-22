import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

export interface Forecast {
  /** the next 24 hours, on the hour */
  hourly: { t: number; temp: number; code: number; pop: number; isDay: boolean }[];
  /** today and the next 6 days */
  daily: { day: string; max: number; min: number; code: number; pop: number }[];
}

const num = z.number().nullable();
const schema = z.object({
  utc_offset_seconds: z.number(),
  hourly: z.object({ time: z.array(z.string()), temperature_2m: z.array(num), weather_code: z.array(num), precipitation_probability: z.array(num), is_day: z.array(num) }),
  daily: z.object({ time: z.array(z.string()), temperature_2m_max: z.array(num), temperature_2m_min: z.array(num), weather_code: z.array(num), precipitation_probability_max: z.array(num) }),
});

/** Parse Open-Meteo's forecast (pure, tested). Local "YYYY-MM-DDTHH:mm" times become epoch ms. */
export function parseForecast(body: unknown, now = Date.now()): Forecast | null {
  const p = schema.safeParse(body);
  if (!p.success) return null;
  const { hourly: h, daily: d, utc_offset_seconds: off } = p.data;
  const at = (s: string) => Date.parse(`${s}:00Z`) - off * 1000;
  const from = Math.floor(now / 3_600_000) * 3_600_000;
  const hourly = h.time
    .map((t, i) => ({ t: at(t), temp: h.temperature_2m[i] ?? NaN, code: h.weather_code[i] ?? 0, pop: h.precipitation_probability[i] ?? 0, isDay: h.is_day[i] === 1 }))
    .filter((x) => x.t >= from && Number.isFinite(x.temp))
    .slice(0, 24);
  const daily = d.time
    .map((day, i) => ({ day, max: d.temperature_2m_max[i] ?? NaN, min: d.temperature_2m_min[i] ?? NaN, code: d.weather_code[i] ?? 0, pop: d.precipitation_probability_max[i] ?? 0 }))
    .filter((x) => Number.isFinite(x.max));
  return { hourly, daily };
}

/** Open-Meteo forecast for a 0.1° cell, cached half an hour. Never throws. */
export async function getForecast(lat: number, lon: number): Promise<Forecast | null> {
  return cached(Math.round(lat * 10) / 10, Math.round(lon * 10) / 10).catch(() => null); // failures are not kept
}

async function cached(lat: number, lon: number): Promise<Forecast> {
  "use cache";
  cacheLife({ stale: 900, revalidate: 1800, expire: 7200 });
  cacheTag("forecast", `forecast:${lat},${lon}`);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=7` +
    `&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max`;
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  const f = r.ok ? parseForecast(await r.json()) : null;
  if (!f) throw new Error(`forecast: ${r.status}`);
  return f;
}
