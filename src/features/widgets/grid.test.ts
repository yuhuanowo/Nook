import { describe, expect, it } from "vitest";
import { boxOf, gridFor, layout, snap, span, STEP, type Grid } from "./grid";

const g: Grid = { cols: 6, rows: 3, cell: 152, x0: 100, y0: 88 };
const S = { w: 1, h: 1 };
const M = { w: 2, h: 1 };

describe("widget grid", () => {
  it("stays clear of the status bar and the home bar", () => {
    for (const [w, h, edge, phone] of [
      [1180, 820, 40, false],
      [820, 1180, 40, false],
      [390, 844, 16, true],
    ] as const) {
      const g = gridFor(w, h, edge, phone, { top: 24, bottom: 34 });
      expect(g.y0).toBeGreaterThanOrEqual((phone ? 116 : edge + 48) + 24);
      expect(g.y0 + span(g.rows, g)).toBeLessThanOrEqual(h - (phone ? 96 : edge + 64) - 34 + 1);
    }
  });
  it("fills the usable area and sits centred, cells sized to the window", () => {
    for (const [w, h] of [
      [1440, 900],
      [1280, 720],
      [1920, 1080],
    ]) {
      const d = gridFor(w, h, 40, false);
      expect(d.cell).toBeGreaterThanOrEqual(148);
      expect(d.cell).toBeLessThanOrEqual(208);
      const gw = d.cols * (d.cell + 16) - 16;
      // centred: the same margin left and right
      expect(Math.abs(d.x0 - (w - d.x0 - gw))).toBeLessThanOrEqual(1);
      // it fills the width or the height (whichever binds), leaving no lopsided strip
      const gh = d.rows * (d.cell + 16) - 16;
      expect(Math.max(gw / (w - 80), gh / (h - 88 - 104))).toBeGreaterThan(0.9);
    }
    const p = gridFor(390, 844, 16, true);
    expect(p.cols).toBe(2);
    expect(Math.abs(p.x0 - (390 - p.x0 - (2 * (p.cell + 16) - 16)))).toBeLessThanOrEqual(1);
  });

  it("reserved cells are never used", () => {
    const l = layout([{ id: "a", size: M, want: { c: 2, r: 1 } }], g, ["2,1", "3,1"]);
    const a = l.get("a")!;
    expect([`${a.c},${a.r}`, `${a.c + 1},${a.r}`].some((k) => k === "2,1" || k === "3,1")).toBe(false);
  });

  it("fresh widgets fill the right-hand column top to bottom", () => {
    const l = layout(
      [
        { id: "a", size: M, want: null },
        { id: "b", size: S, want: null },
        { id: "c", size: M, want: null },
      ],
      g,
    );
    expect(l.get("a")).toEqual({ c: 0, r: 0 });
    expect(l.get("b")).toEqual({ c: 0, r: 1 });
    expect(l.get("c")).toEqual({ c: 0, r: 2 });
  });

  it("on a phone they fill row by row from the left, like iOS", () => {
    const phone: Grid = {
      cols: 2,
      rows: 4,
      cell: 152,
      x0: 27,
      y0: 72,
      flow: "row",
    };
    const l = layout(
      [
        { id: "a", size: M, want: null },
        { id: "b", size: S, want: null },
        { id: "c", size: S, want: null },
      ],
      phone,
    );
    expect(l.get("a")).toEqual({ c: 0, r: 0 });
    expect(l.get("b")).toEqual({ c: 1, r: 1 }); // left
    expect(l.get("c")).toEqual({ c: 0, r: 1 }); // right
  });

  it("never overlaps: a taken cell sends the next one to the nearest free spot", () => {
    const l = layout(
      [
        { id: "a", size: M, want: { c: 2, r: 1 } },
        { id: "b", size: M, want: { c: 2, r: 1 } },
      ],
      g,
    );
    expect(l.get("a")).toEqual({ c: 2, r: 1 });
    const b = l.get("b")!;
    expect(b).not.toEqual({ c: 2, r: 1 });
    expect(Math.abs(b.c - 2) + Math.abs(b.r - 1)).toBeLessThanOrEqual(2);
    // and the boxes don't intersect
    const A = boxOf(l.get("a")!, M, g);
    const B = boxOf(b, M, g);
    const overlap = A.left < B.left + B.width && B.left < A.left + A.width && A.top < B.top + B.height && B.top < A.top + A.height;
    expect(overlap).toBe(false);
  });

  it("a widget with no room left isn't placed (never on top of another)", () => {
    const tiny: Grid = { cols: 2, rows: 1, cell: 152, x0: 0, y0: 0 };
    const l = layout(
      [
        { id: "a", size: M, want: null },
        { id: "b", size: M, want: null },
      ],
      tiny,
    );
    expect(l.has("a")).toBe(true);
    expect(l.has("b")).toBe(false);
  });

  it("a wanted cell off a smaller grid is pulled back onto it", () => {
    expect(layout([{ id: "a", size: M, want: { c: 9, r: 9 } }], g).get("a")).toEqual({ c: 4, r: 2 });
  });

  it("snaps a pixel position to the nearest cell", () => {
    const box = boxOf({ c: 1, r: 2 }, M, g);
    expect(snap(box.left + 40, box.top - 50, M, g)).toEqual({ c: 1, r: 2 });
    expect(snap(box.left + STEP * 0.6, box.top, M, g)).toEqual({ c: 0, r: 2 });
    expect(snap(-999, -999, M, g)).toEqual({ c: 4, r: 0 });
  });
});
