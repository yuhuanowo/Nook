import { describe, expect, it } from "vitest";
import { daylight, skyAt } from "./derive";

const ZHONGLI = { lat: 24.97, lon: 121.26 };
const at = (iso: string) => new Date(iso).getTime();

describe("skyAt", () => {
  it("puts the sun high and roughly south at local noon", () => {
    const s = skyAt(at("2026-12-02T12:00:00+08:00"), ZHONGLI.lat, ZHONGLI.lon);
    const altDeg = (s.sunAltitude * 180) / Math.PI;
    expect(altDeg).toBeGreaterThan(35);
    expect(altDeg).toBeLessThan(50);
    expect(Math.abs(s.sunAzimuth)).toBeLessThan(0.3);
  });

  it("puts the sun below the horizon at 21:00 and in the west at 17:00", () => {
    expect(skyAt(at("2026-12-02T21:00:00+08:00"), ZHONGLI.lat, ZHONGLI.lon).sunAltitude).toBeLessThan(0);
    const eve = skyAt(at("2026-12-02T17:00:00+08:00"), ZHONGLI.lat, ZHONGLI.lon);
    expect(eve.sunAzimuth).toBeGreaterThan(0.5); // west of south
  });

  it("daylight is 0 at night and 1 at noon", () => {
    expect(daylight(skyAt(at("2026-12-02T23:00:00+08:00"), ZHONGLI.lat, ZHONGLI.lon).sunAltitude)).toBe(0);
    expect(daylight(skyAt(at("2026-12-02T12:00:00+08:00"), ZHONGLI.lat, ZHONGLI.lon).sunAltitude)).toBe(1);
  });
});

describe("default location from the time zone", () => {
  it("uses a city for a known zone and the zone's meridian otherwise", async () => {
    const { defaultLocation } = await import("./derive");
    const real = Intl.DateTimeFormat;
    const fake = (tz: string) => (() => ({ resolvedOptions: () => ({ timeZone: tz }) })) as unknown as typeof Intl.DateTimeFormat;
    try {
      Intl.DateTimeFormat = fake("Asia/Tokyo");
      expect(defaultLocation().city).toBe("tokyo");
      Intl.DateTimeFormat = fake("Europe/Madrid");
      const m = defaultLocation();
      expect(m.city).toBeNull();
      expect(m.zone).toBe("Madrid");
      expect(Number.isFinite(m.lon)).toBe(true);
      // UTC is a zone like any other: the sun on its meridian, not some author's home town
      Intl.DateTimeFormat = fake("UTC");
      const u = defaultLocation();
      expect(u.zone).toBe("UTC");
      expect(u.city).toBeNull();
      expect(u.lon).toBeCloseTo((-new Date().getTimezoneOffset() / 60) * 15);
    } finally {
      Intl.DateTimeFormat = real;
    }
  });
});
