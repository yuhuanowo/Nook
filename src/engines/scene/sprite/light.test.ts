import { describe, expect, it } from "vitest";
import { skyLight } from "./light";

describe("sky light from the sun's altitude", () => {
  it("noon is plain day, midnight deep night", () => {
    expect(skyLight(60)).toMatchObject({ day: 1, golden: 0, blue: 0, deep: 0 });
    expect(skyLight(-40)).toMatchObject({ day: 0, golden: 0, blue: 0, deep: 1 });
  });
  it("a low sun is golden, just after sunset is blue", () => {
    expect(skyLight(3).golden).toBe(1);
    expect(skyLight(-8).blue).toBe(1);
    expect(skyLight(-8).golden).toBe(0);
  });
  it("day rises smoothly across the whole twilight, no step", () => {
    let prev = skyLight(-12).day;
    for (let a = -11.5; a <= 12; a += 0.5) {
      const d = skyLight(a).day;
      expect(d).toBeGreaterThanOrEqual(prev);
      expect(d - prev).toBeLessThan(0.06);
      prev = d;
    }
  });
});
