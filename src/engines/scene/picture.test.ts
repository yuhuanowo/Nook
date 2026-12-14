import { describe, expect, it } from "vitest";
import { analysePixels } from "./picture";

const fill = (r: number, g: number, b: number, n = 100) => Uint8ClampedArray.from(Array.from({ length: n }, () => [r, g, b, 255]).flat());

describe("analysePixels (the picture's light and brightness)", () => {
  it("reads a pale picture as bright", () => {
    expect(analysePixels(fill(240, 240, 235)).brightness).toBeGreaterThan(0.9);
  });
  it("reads a dark picture as dark, and falls back to a warm light", () => {
    const a = analysePixels(fill(10, 12, 20));
    expect(a.brightness).toBeLessThan(0.1);
    expect(a.light).toMatch(/^hsl\(\d+ \d+% 80%\)$/);
  });
  it("takes the light from the most saturated mid-bright colour", () => {
    const px = [...fill(20, 20, 20, 50), ...fill(255, 120, 20, 5), ...fill(120, 120, 130, 50)];
    expect(analysePixels(Uint8ClampedArray.from(px)).light).toMatch(/^hsl\(2[0-9]|3[0-9] /);
  });
  it("copes with nothing", () => {
    expect(analysePixels(new Uint8ClampedArray(0)).brightness).toBe(0.3);
  });
});
