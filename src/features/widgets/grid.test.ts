import { describe, expect, it } from "vitest";
import { boxOf, gridFor, layout, snap, STEP, type Grid } from "./grid";

const g: Grid = { cols: 6, rows: 3, x0: 100, y0: 88 };
const S = { w: 1, h: 1 };
const M = { w: 2, h: 1 };

describe("widget grid", () => {
  it("fits the viewport and hugs the right edge on desktop, centres on phones", () => {
    const d = gridFor(1440, 900, 40, false);
    expect(d.cols).toBe(8);
    expect(d.x0 + d.cols * STEP - 16).toBe(1440 - 40);
    const p = gridFor(390, 844, 16, true);
    expect(p.cols).toBe(2);
    expect(p.x0).toBeCloseTo((390 - (2 * STEP - 16)) / 2);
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
    const phone: Grid = { cols: 2, rows: 4, x0: 27, y0: 72, flow: "row" };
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
