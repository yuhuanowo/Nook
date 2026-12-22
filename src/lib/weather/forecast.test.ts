import { describe, expect, it } from "vitest";
import { parseForecast } from "./forecast";

describe("forecast", () => {
  it("turns local times into epoch ms and keeps the next 24 hours from now", () => {
    const hours = Array.from({ length: 30 }, (_, i) => `2026-12-11T${String(i % 24).padStart(2, "0")}:00`);
    const body = {
      utc_offset_seconds: 8 * 3600,
      hourly: {
        time: hours,
        temperature_2m: hours.map((_, i) => 15 + i),
        weather_code: hours.map(() => 3),
        precipitation_probability: hours.map(() => 20),
        is_day: hours.map((_, i) => (i > 6 && i < 18 ? 1 : 0)),
      },
      daily: { time: ["2026-12-11", "2026-12-12"], temperature_2m_max: [22, 20], temperature_2m_min: [14, 13], weather_code: [3, 61], precipitation_probability_max: [20, 80] },
    };
    // 10:30 in Taipei
    const f = parseForecast(body, Date.UTC(2026, 11, 11, 2, 30))!;
    expect(f.hourly[0].t).toBe(Date.UTC(2026, 11, 11, 2, 0));
    expect(f.hourly[0].temp).toBe(25);
    expect(f.daily).toEqual([
      { day: "2026-12-11", max: 22, min: 14, code: 3, pop: 20 },
      { day: "2026-12-12", max: 20, min: 13, code: 61, pop: 80 },
    ]);
  });
  it("rejects a body that isn't a forecast", () => expect(parseForecast({ nope: 1 })).toBeNull());
});
