import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./library", () => ({ fileBytes: vi.fn() }));
import { cropOf, figureRef, inkBox } from "./page-views";

describe("figures taken from a page", () => {
  it("reads the address a note uses, and nothing else", () => {
    expect(figureRef("/api/study/files/38e9ca3f-ecf2/pages/8?crop=5,12,60,45")).toEqual({ id: "38e9ca3f-ecf2", page: 8, crop: "5,12,60,45" });
    expect(figureRef("/api/study/files/a/pages/8")).toEqual({ id: "a", page: 8, crop: null });
    for (const u of ["https://x.test/api/study/files/a/pages/8", "/api/study/files/../pages/8", "/api/study/files/a/pages/8?crop=<x>", "/etc/passwd"]) expect(figureRef(u), u).toBeNull();
  });

  it("a crop that makes no sense is the whole page", () => {
    expect(cropOf("10,20,60,80")).toEqual([0.1, 0.2, 0.6, 0.8]);
    for (const c of [null, "", "1,2,3", "60,10,20,50", "10,10,11,90", "a,b,c,d"]) expect(cropOf(c)).toEqual([0, 0, 1, 1]);
    expect(cropOf("-5,0,120,50")).toEqual([0, 0, 1, 0.5]);
  });

  it("blank edges around a figure go, a blank picture stays", () => {
    const [w, h] = [100, 80];
    const px = new Uint8ClampedArray(w * h * 4).fill(255);
    expect(inkBox(px, w, h)).toEqual([0, 0, w, h]);
    for (let y = 30; y <= 50; y++) for (let x = 20; x <= 60; x++) px.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
    expect(inkBox(px, w, h, 5)).toEqual([15, 25, 66, 56]);
  });
});
