import { describe, expect, it } from "vitest";
import { wmoToInfo } from "./wmo";

describe("wmoToInfo", () => {
  it("clear / cloudy", () => {
    expect(wmoToInfo(0).precip.kind).toBe("none");
    expect(wmoToInfo(3).cloud).toBeGreaterThan(wmoToInfo(1).cloud);
  });
  it("fog", () => {
    expect(wmoToInfo(45).fog).toBeGreaterThan(0.5);
    expect(wmoToInfo(48).precip.kind).toBe("none");
  });
  it("drizzle", () => {
    for (const c of [51, 53, 55, 56, 57]) expect(wmoToInfo(c).precip.kind).toBe("drizzle");
    expect(wmoToInfo(55).precip.intensity).toBeGreaterThan(wmoToInfo(51).precip.intensity);
  });
  it("rain intensity grows with code", () => {
    expect(wmoToInfo(61).precip.intensity).toBeLessThan(wmoToInfo(63).precip.intensity);
    expect(wmoToInfo(63).precip.intensity).toBeLessThan(wmoToInfo(65).precip.intensity);
    expect(wmoToInfo(80).precip.intensity).toBeLessThan(wmoToInfo(82).precip.intensity);
    for (const c of [61, 63, 65, 66, 67, 80, 81, 82]) expect(wmoToInfo(c).precip.kind).toBe("rain");
  });
  it("snow", () => {
    for (const c of [71, 73, 75, 77, 85, 86]) expect(wmoToInfo(c).precip.kind).toBe("snow");
  });
  it("storm", () => {
    for (const c of [95, 96, 99]) expect(wmoToInfo(c).precip.kind).toBe("storm");
    expect(wmoToInfo(99).precip.intensity).toBe(1);
  });
  it("unknown code is harmless", () => {
    expect(wmoToInfo(1234).precip.kind).toBe("none");
  });
  it("intensity within 0..1", () => {
    for (let c = 0; c < 100; c++) {
      const i = wmoToInfo(c);
      expect(i.precip.intensity).toBeGreaterThanOrEqual(0);
      expect(i.precip.intensity).toBeLessThanOrEqual(1);
    }
  });
});
