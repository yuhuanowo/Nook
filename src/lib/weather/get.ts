import { cacheLife, cacheTag } from "next/cache";
import type { WeatherSnapshot } from "../../engines/bridge/types";
import { fetchCwa } from "./cwa";
import { fetchOpenMeteo } from "./open-meteo";

export const WEATHER_CACHE_TAG = "weather";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Server-side weather lookup: CWA (Taiwan, needs CWA_API_KEY) then Open-Meteo.
 * Cached ~10 min per 0.01° cell. Never throws.
 */
export async function getWeather(
  lat: number,
  lon: number,
): Promise<WeatherSnapshot | null> {
  return getWeatherRounded(round2(lat), round2(lon));
}

async function getWeatherRounded(
  lat: number,
  lon: number,
): Promise<WeatherSnapshot | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 1800 });
  cacheTag(WEATHER_CACHE_TAG, `weather:${lat},${lon}`);
  try {
    return (await fetchCwa(lat, lon)) ?? (await fetchOpenMeteo(lat, lon));
  } catch {
    return null;
  }
}
