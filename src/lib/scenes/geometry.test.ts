import { describe, expect, it } from "vitest";
import { cleanName, fitWithin, focusFromPointer, focusPosition, looksPixelArt, nearestCell, thumbSize, tidyName } from "./geometry";

describe("fitWithin (downscale maths)", () => {
  it("never enlarges", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600, scale: 1 });
    expect(fitWithin(2560, 1440)).toMatchObject({ width: 2560, height: 1440, scale: 1 });
  });
  it("shrinks the long side to the limit, keeping the proportions", () => {
    expect(fitWithin(5120, 2880)).toEqual({ width: 2560, height: 1440, scale: 0.5 });
    const t = fitWithin(3000, 4000);
    expect(t.height).toBe(2560);
    expect(t.width).toBe(1920);
  });
  it("keeps a sliver at least one pixel", () => {
    expect(fitWithin(100000, 10).height).toBeGreaterThanOrEqual(1);
  });
  it("makes thumbnails", () => {
    expect(thumbSize(1920, 1080)).toMatchObject({ width: 360, height: 203 });
    expect(thumbSize(200, 100)).toMatchObject({ width: 200, height: 100 });
  });
});

describe("pixel art and focus", () => {
  it("small pictures are taken for pixel art", () => {
    expect(looksPixelArt(320, 180)).toBe(true);
    expect(looksPixelArt(640, 360)).toBe(true);
    expect(looksPixelArt(1920, 1080)).toBe(false);
  });
  it("turns a focus point into object-position", () => {
    expect(focusPosition(0.5, 0.5)).toBe("50% 50%");
    expect(focusPosition(-3, 7)).toBe("0% 100%");
    expect(focusPosition(NaN, 0.25)).toBe("0% 25%");
  });
  it("reads a pointer inside a box, clamped to it", () => {
    const r = { left: 10, top: 20, width: 100, height: 50 };
    expect(focusFromPointer(60, 45, r)).toEqual({ x: 0.5, y: 0.5 });
    expect(focusFromPointer(-500, 900, r)).toEqual({ x: 0, y: 1 });
  });
  it("finds the nearest of nine cells", () => {
    expect(nearestCell(0, 0)).toEqual({ col: 0, row: 0 });
    expect(nearestCell(0.5, 0.5)).toEqual({ col: 1, row: 1 });
    expect(nearestCell(0.9, 0.2)).toEqual({ col: 2, row: 0 });
  });
});

describe("names", () => {
  it("cleans a file name", () => {
    expect(cleanName("IMG_0423.JPG")).toBe("IMG 0423");
    expect(cleanName("my-holiday_photo.final.webp")).toBe("my holiday photo final");
    expect(cleanName("海邊的夕陽.png")).toBe("海邊的夕陽");
    expect(cleanName(".png")).toBe("");
  });
  it("caps a name at 40 characters, by character not byte", () => {
    expect(Array.from(cleanName("a".repeat(100) + ".png")).length).toBe(40);
    expect(Array.from(tidyName("好".repeat(60))).length).toBe(40);
  });
  it("keeps typed names to one clean line", () => {
    expect(tidyName("  a\n\tb \u0000 c  ")).toBe("a b c");
  });
});
