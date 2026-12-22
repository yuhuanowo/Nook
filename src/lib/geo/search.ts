import "server-only";

export interface PlaceHit {
  id: number;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

/**
 * Places matching a typed name (Open-Meteo's geocoding). Asked from the server so what someone types and
 * their address go to one place, ours (docs/data-and-privacy.md). Open-Meteo matches Chinese names only in
 * full (「台北市」, not 「台北」), so the name is tried as typed, then with 市, then with 臺/台 swapped.
 */
export async function searchPlaces(q: string): Promise<PlaceHit[]> {
  // i18n: keep-block (the query is matched in Chinese, not shown)
  const swap = (x: string) => (x.includes("臺") ? x.replaceAll("臺", "台") : x.replaceAll("台", "臺"));
  const tries = [q, ...(/[一-鿿]$/.test(q) && !q.endsWith("市") ? [`${q}市`, `${swap(q)}市`] : []), swap(q)];
  for (const t of [...new Set(tries)]) {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(t)}&count=5&language=zh`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`geocoding answered HTTP ${r.status}`);
    const j = (await r.json()) as { results?: PlaceHit[] };
    if (j.results?.length) return j.results.map(({ id, name, admin1, country, latitude, longitude }) => ({ id, name, admin1, country, latitude, longitude }));
  }
  return [];
}
