import * as SunCalc from "suncalc";
import { z } from "zod";
import type { PrecipKind, WeatherSnapshot } from "../../engines/bridge/types";
import { clamp01, wmoToInfo } from "./wmo";

/**
 * CWA open data, dataset O-A0003-001 (自動氣象站-氣象觀測資料, 10-min).
 * Field names verified against the official standard doc V1.05:
 * https://opendata.cwa.gov.tw/opendatadoc/Observation/O-A0003-001.pdf
 *   records.Station[]:
 *     StationName, StationId, ObsTime.DateTime,
 *     GeoInfo.{Coordinates[{CoordinateName:"TWD67"|"WGS84",StationLatitude,StationLongitude}],
 *              StationAltitude, CountyName, TownName},
 *     WeatherElement.{Weather, Now.Precipitation, WindDirection, WindSpeed, AirTemperature,
 *                     RelativeHumidity, VisibilityDescription, ...},
 *     RainfallElement.{Now,Past10Min,Past1hr,...}.Precipitation
 *   Missing values are "-99" (or "-98" no rain for 6h, "T" trace, "X" broken).
 */

const CWA_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0003-001";
/** Taiwan + Penghu/Kinmen/Matsu. */
const BBOX = { latMin: 21.8, latMax: 26.5, lonMin: 118.0, lonMax: 122.1 };
const MAX_STATION_KM = 40;
const MAX_OBS_AGE_MS = 3 * 3600_000;

export function inTaiwan(lat: number, lon: number): boolean {
  return lat >= BBOX.latMin && lat <= BBOX.latMax && lon >= BBOX.lonMin && lon <= BBOX.lonMax;
}

const loose = z.union([z.string(), z.number()]).optional().catch(undefined);

const stationSchema = z.object({
  StationName: z.string().optional().catch(undefined),
  StationId: z.string().optional().catch(undefined),
  ObsTime: z
    .object({ DateTime: z.string().optional().catch(undefined) })
    .optional()
    .catch(undefined),
  GeoInfo: z
    .object({
      Coordinates: z
        .array(
          z.object({
            CoordinateName: z.string().optional().catch(undefined),
            StationLatitude: loose,
            StationLongitude: loose,
          }),
        )
        .optional()
        .catch(undefined),
      CountyName: z.string().optional().catch(undefined),
      TownName: z.string().optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  WeatherElement: z
    .object({
      Weather: z.string().optional().catch(undefined),
      Now: z.object({ Precipitation: loose }).optional().catch(undefined),
      WindSpeed: loose,
      AirTemperature: loose,
      VisibilityDescription: loose,
    })
    .optional()
    .catch(undefined),
  RainfallElement: z
    .object({
      Past10Min: z.object({ Precipitation: loose }).optional().catch(undefined),
      Past1hr: z.object({ Precipitation: loose }).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});
type Station = z.infer<typeof stationSchema>;

const responseSchema = z.object({
  records: z.object({ Station: z.array(z.unknown()) }),
});

/** CWA numeric string → number, or null for -99/-98/T/X/garbage. */
export function cwaNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > -90 ? v : null;
  if (typeof v !== "string") return null;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n > -90 && /^-?\d/.test(v.trim()) ? n : null;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

function stationCoords(s: Station): { lat: number; lon: number } | null {
  const list = s.GeoInfo?.Coordinates ?? [];
  const pick = list.find((c) => c.CoordinateName === "WGS84") ?? list[0];
  const lat = cwaNum(pick?.StationLatitude);
  const lon = cwaNum(pick?.StationLongitude);
  return lat != null && lon != null ? { lat, lon } : null;
}

interface TextWeather {
  code: number;
  cloud: number;
  fog: number;
  kind: PrecipKind;
  /** default intensity implied by the text alone */
  intensity: number;
}

// i18n: keep-block (matches CWA's own Chinese weather words, which is data, not UI text)
/** CWA "Weather" text = cloud (晴/多雲/陰) + phenomenon (有雨, 有雷雨, 有霧…). */
export function parseCwaWeatherText(text: string | undefined | null): TextWeather | null {
  const t = (text ?? "").trim();
  if (!t || t === "-" || t.startsWith("-99")) return null;
  const cloud = t.startsWith("晴") ? 0.1 : t.startsWith("多雲") ? 0.55 : t.startsWith("陰") ? 0.9 : 0.6;
  const base = t.startsWith("晴") ? 0 : t.startsWith("多雲") ? 2 : 3;
  const mk = (code: number, extraCloud = 0, fog = 0): TextWeather => {
    const w = wmoToInfo(code);
    return {
      code,
      cloud: Math.max(cloud, extraCloud || w.cloud),
      fog: Math.max(fog, w.fog),
      kind: w.precip.kind,
      intensity: w.precip.intensity,
    };
  };
  if (/大雷/.test(t)) return mk(99);
  if (/雷雹|雹/.test(t)) return mk(96);
  if (/雷/.test(t)) return mk(95); // 有雷雨 / 有雷雪 / 有雷聲 / 有雷
  if (/閃電/.test(t)) return mk(95);
  if (/大雪/.test(t)) return mk(75);
  if (/雨雪/.test(t)) return mk(67);
  if (/雪珠|冰珠|雪/.test(t)) return mk(77);
  if (/陣雨/.test(t)) return mk(80);
  if (/雨/.test(t)) return mk(61);
  if (/霧/.test(t)) return mk(45);
  if (/靄/.test(t)) return { ...mk(base), fog: 0.35 };
  if (/霾/.test(t)) return { ...mk(base), fog: 0.2 };
  return mk(base);
}

/** mm/h → 0..1 (1 mm/h light ≈ .2, 25 mm/h downpour = 1). */
const intensityFromMmH = (mmh: number) => clamp01(Math.sqrt(mmh / 25));

function visibilityKm(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return null;
  const m = /(\d+(?:\.\d+)?)/.exec(v);
  return m ? Number.parseFloat(m[1]) : null;
}

/** Pure mapping of an O-A0003-001 response body to a snapshot (null when unusable). */
export function parseCwa(body: unknown, lat: number, lon: number, now = Date.now()): WeatherSnapshot | null {
  const r = responseSchema.safeParse(body);
  if (!r.success) return null;

  let best: { s: Station; km: number } | null = null;
  for (const raw of r.data.records.Station) {
    const s = stationSchema.safeParse(raw);
    if (!s.success) continue;
    const c = stationCoords(s.data);
    if (!c) continue;
    // need a live thermometer, otherwise the station is just a rain gauge
    if (cwaNum(s.data.WeatherElement?.AirTemperature) == null) continue;
    const obs = s.data.ObsTime?.DateTime ? Date.parse(s.data.ObsTime.DateTime) : NaN;
    if (Number.isFinite(obs) && now - obs > MAX_OBS_AGE_MS) continue;
    const km = haversineKm(lat, lon, c.lat, c.lon);
    if (!best || km < best.km) best = { s: s.data, km };
  }
  if (!best || best.km > MAX_STATION_KM) return null;

  const { s } = best;
  const we = s.WeatherElement;
  const tempC = cwaNum(we?.AirTemperature) as number;
  const wind = clamp01((cwaNum(we?.WindSpeed) ?? 0) / 15);

  const p10 = cwaNum(s.RainfallElement?.Past10Min?.Precipitation);
  const p1h = cwaNum(s.RainfallElement?.Past1hr?.Precipitation);
  const mmh = p10 != null ? p10 * 6 : (p1h ?? 0);

  const text = parseCwaWeatherText(we?.Weather);
  let code = text?.code ?? 2;
  let kind: PrecipKind = text?.kind ?? "none";
  let intensity = text?.intensity ?? 0;
  let cloud = text?.cloud ?? 0.6;
  let fog = text?.fog ?? 0;

  if (kind === "none" && mmh >= 0.3) {
    // gauge says it rains even though the text does not
    kind = mmh < 1 ? "drizzle" : "rain";
    code = kind === "drizzle" ? 51 : 61;
    intensity = intensityFromMmH(mmh);
    cloud = Math.max(cloud, 0.85);
  } else if (kind !== "none" && kind !== "snow" && mmh > 0) {
    intensity = clamp01(0.3 * intensity + 0.7 * intensityFromMmH(mmh));
  }

  const visKm = visibilityKm(we?.VisibilityDescription);
  if (visKm != null) fog = Math.max(fog, clamp01((5 - visKm) / 4.8));

  const obsAt = s.ObsTime?.DateTime ? Date.parse(s.ObsTime.DateTime) : NaN;
  const at = Number.isFinite(obsAt) ? obsAt : now;
  const sunAlt = SunCalc.getPosition(new Date(at), lat, lon).altitude;

  const county = s.GeoInfo?.CountyName ?? "";
  const town = s.GeoInfo?.TownName ?? "";
  const locationName = `${county}${town}` || s.StationName || undefined;

  return {
    code,
    precip: { kind, intensity: kind === "none" ? 0 : intensity },
    cloud,
    fog,
    wind,
    tempC,
    isDay: sunAlt > -0.05,
    source: "cwa",
    locationName,
    lat,
    lon,
    at,
  };
}

/** Returns null outside Taiwan, without a key, or on any error. */
export async function fetchCwa(lat: number, lon: number): Promise<WeatherSnapshot | null> {
  const key = process.env.CWA_API_KEY;
  if (!key || !inTaiwan(lat, lon)) return null;
  try {
    const url = `${CWA_URL}?Authorization=${encodeURIComponent(key)}&format=JSON`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return parseCwa(await res.json(), lat, lon);
  } catch {
    return null;
  }
}
