import { z } from "zod";
import type { PrecipKind, WeatherSnapshot } from "../../engines/bridge/types";
import { clamp01, wmoToInfo } from "./wmo";

/** Open-Meteo data is CC BY 4.0 — show this wherever weather is displayed. */
export const OPEN_METEO_ATTRIBUTION =
  "Weather data by Open-Meteo.com (CC BY 4.0) — https://open-meteo.com/";

const num = z.number().nullish();

const responseSchema = z.object({
  current: z.object({
    time: z.string().optional(),
    weather_code: num,
    cloud_cover: num,
    precipitation: num,
    rain: num,
    showers: num,
    snowfall: num,
    wind_speed_10m: num,
    temperature_2m: num,
    is_day: num,
    relative_humidity_2m: num,
    visibility: num,
  }),
  utc_offset_seconds: z.number().optional(),
});

export const OPEN_METEO_CURRENT =
  "weather_code,cloud_cover,precipitation,rain,showers,snowfall,wind_speed_10m,temperature_2m,is_day,relative_humidity_2m,visibility";

export function openMeteoUrl(lat: number, lon: number): string {
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=${OPEN_METEO_CURRENT}&wind_speed_unit=ms&timezone=auto`
  );
}

/** Visibility (m) → fog 0..1. >=5 km clear, <=200 m dense. */
export function fogFromVisibility(m: number | null | undefined): number {
  if (m == null || !Number.isFinite(m)) return 0;
  return clamp01((5000 - m) / 4800);
}

/** Pure mapping of an Open-Meteo response body to a snapshot (null if unusable). */
export function parseOpenMeteo(
  body: unknown,
  lat: number,
  lon: number,
  now = Date.now(),
): WeatherSnapshot | null {
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) return null;
  const c = parsed.data.current;
  if (c.weather_code == null && c.temperature_2m == null) return null;

  const code = c.weather_code ?? 0;
  const info = wmoToInfo(code);
  let kind: PrecipKind = info.precip.kind;
  let intensity = info.precip.intensity;

  // Measured precipitation (mm/h-ish; snowfall in cm) refines the code's intensity.
  const snowCm = c.snowfall ?? 0;
  const mm = c.precipitation ?? (c.rain ?? 0) + (c.showers ?? 0);
  const measured =
    kind === "snow" || snowCm > 0 ? clamp01(snowCm / 2) : clamp01(mm / 8);
  if (kind === "none") {
    if (snowCm >= 0.1) {
      kind = "snow";
      intensity = measured;
    } else if (mm >= 0.1) {
      kind = mm < 0.5 ? "drizzle" : "rain";
      intensity = Math.max(0.1, measured);
    }
  } else if (snowCm > 0 || mm > 0) {
    intensity = clamp01(0.4 * intensity + 0.6 * measured);
  }

  const cloud =
    c.cloud_cover != null ? clamp01(c.cloud_cover / 100) : info.cloud;
  const fog = Math.max(info.fog, fogFromVisibility(c.visibility));

  return {
    code,
    precip: { kind, intensity: kind === "none" ? 0 : intensity },
    cloud,
    fog,
    wind: clamp01((c.wind_speed_10m ?? 0) / 15),
    tempC: c.temperature_2m ?? 20,
    isDay: c.is_day == null ? true : c.is_day === 1,
    source: "open-meteo",
    lat,
    lon,
    at: now,
  };
}

export async function fetchOpenMeteo(
  lat: number,
  lon: number,
): Promise<WeatherSnapshot | null> {
  try {
    const res = await fetch(openMeteoUrl(lat, lon), {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return parseOpenMeteo(await res.json(), lat, lon);
  } catch {
    return null;
  }
}
