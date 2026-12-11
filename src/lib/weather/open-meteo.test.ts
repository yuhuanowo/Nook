import { describe, expect, it } from "vitest";
import { fogFromVisibility, openMeteoUrl, parseOpenMeteo } from "./open-meteo";

const base = {
  weather_code: 0,
  cloud_cover: 10,
  precipitation: 0,
  rain: 0,
  showers: 0,
  snowfall: 0,
  wind_speed_10m: 3,
  temperature_2m: 20,
  is_day: 1,
  relative_humidity_2m: 80,
  visibility: 20000,
};
const mk = (o: Record<string, unknown>) => ({ current: { ...base, ...o } });

describe("open-meteo", () => {
  it("url", () => {
    const u = openMeteoUrl(24.97, 121.26);
    expect(u).toContain("latitude=24.97");
    expect(u).toContain("timezone=auto");
  });
  it("clear day", () => {
    const w = parseOpenMeteo(mk({}), 1, 2, 0)!;
    expect(w.source).toBe("open-meteo");
    expect(w.precip.kind).toBe("none");
    expect(w.cloud).toBeCloseTo(0.1);
    expect(w.wind).toBeCloseTo(0.2);
    expect(w.isDay).toBe(true);
    expect(w.fog).toBe(0);
  });
  it("fog from visibility", () => {
    expect(fogFromVisibility(200)).toBe(1);
    expect(fogFromVisibility(10000)).toBe(0);
    expect(parseOpenMeteo(mk({ visibility: 300 }), 1, 2)!.fog).toBeGreaterThan(0.9);
  });
  it("measured mm/h boosts intensity", () => {
    const light = parseOpenMeteo(mk({ weather_code: 61, precipitation: 0.5 }), 1, 2)!;
    const heavy = parseOpenMeteo(mk({ weather_code: 61, precipitation: 12 }), 1, 2)!;
    expect(heavy.precip.intensity).toBeGreaterThan(light.precip.intensity);
  });
  it("precip without a code still shows rain", () => {
    expect(parseOpenMeteo(mk({ precipitation: 2 }), 1, 2)!.precip.kind).toBe("rain");
  });
  it("wind clamps", () => {
    expect(parseOpenMeteo(mk({ wind_speed_10m: 40 }), 1, 2)!.wind).toBe(1);
  });
  it("garbage", () => {
    expect(parseOpenMeteo({}, 1, 2)).toBeNull();
    expect(parseOpenMeteo(null, 1, 2)).toBeNull();
  });
});
