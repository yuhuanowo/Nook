import { describe, expect, it } from "vitest";
import fixture from "./fixtures/cwa-o-a0003-001.json";
import { cwaNum, haversineKm, inTaiwan, parseCwa, parseCwaWeatherText } from "./cwa";

const NOW = Date.parse("2026-12-02T20:50:00+08:00");

describe("cwa helpers", () => {
  it("cwaNum handles sentinels", () => {
    expect(cwaNum("12.5")).toBe(12.5);
    expect(cwaNum("-99")).toBeNull();
    expect(cwaNum("-98")).toBeNull();
    expect(cwaNum("T")).toBeNull();
    expect(cwaNum("X")).toBeNull();
    expect(cwaNum(undefined)).toBeNull();
    expect(cwaNum(3)).toBe(3);
  });
  it("haversine", () => {
    expect(haversineKm(25, 121, 25, 121)).toBeCloseTo(0, 5);
    expect(haversineKm(25.0, 121.0, 26.0, 121.0)).toBeCloseTo(111.2, 0);
  });
  it("bbox", () => {
    expect(inTaiwan(24.97, 121.26)).toBe(true);
    expect(inTaiwan(35.68, 139.69)).toBe(false);
  });
  it("weather text", () => {
    expect(parseCwaWeatherText("晴")?.kind).toBe("none");
    expect(parseCwaWeatherText("多雲")?.cloud).toBeGreaterThan(parseCwaWeatherText("晴")!.cloud);
    expect(parseCwaWeatherText("陰有雨")?.kind).toBe("rain");
    expect(parseCwaWeatherText("多雲有陣雨")?.code).toBe(80);
    expect(parseCwaWeatherText("陰有雷雨")?.kind).toBe("storm");
    expect(parseCwaWeatherText("晴有霧")?.fog).toBeGreaterThan(0.5);
    expect(parseCwaWeatherText("有大雪")?.kind).toBe("snow");
    expect(parseCwaWeatherText("-99")).toBeNull();
  });
});

describe("parseCwa", () => {
  it("picks nearest live station and maps fields", () => {
    const w = parseCwa(fixture, 24.97, 121.26, NOW)!;
    expect(w.source).toBe("cwa");
    expect(w.locationName).toBe("桃園市中壢區");
    expect(w.precip.kind).toBe("rain");
    expect(w.precip.intensity).toBeGreaterThan(0.3); // 0.5mm/10min = 3mm/h
    expect(w.tempC).toBe(17.8);
    expect(w.wind).toBeCloseTo(3.2 / 15);
    expect(w.isDay).toBe(false);
    expect(w.fog).toBeLessThan(0.1);
    expect(w.cloud).toBeGreaterThan(0.8);
    expect(w.lat).toBe(24.97);
  });
  it("skips stations without a thermometer", () => {
    const w = parseCwa(fixture, 24.9701, 121.2581, NOW)!;
    expect(w.locationName).toBe("桃園市中壢區");
    expect(w.tempC).toBe(17.8);
  });
  it("null when no station is near", () => {
    expect(parseCwa(fixture, 23.0, 120.2, NOW)).toBeNull();
  });
  it("null on stale observations", () => {
    expect(parseCwa(fixture, 24.97, 121.26, NOW + 5 * 3600_000)).toBeNull();
  });
  it("null on garbage", () => {
    expect(parseCwa(null, 24, 121)).toBeNull();
    expect(parseCwa({ records: { Station: [1, "x", {}] } }, 24, 121)).toBeNull();
    expect(parseCwa({ success: "false" }, 24, 121)).toBeNull();
  });
  it("gauge rain overrides dry text", () => {
    const body = structuredClone(fixture) as typeof fixture;
    body.records.Station[0].WeatherElement.Weather = "多雲";
    const w = parseCwa(body, 24.97, 121.26, NOW)!;
    expect(w.precip.kind).toBe("rain");
  });
});
