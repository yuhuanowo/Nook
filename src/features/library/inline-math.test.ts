import { describe, expect, it } from "vitest";
import { splitMath } from "./InlineMath";

describe("inline formulas", () => {
  it("splits text and $…$ / $$…$$", () => {
    expect(splitMath("$x^2$ 的導數是？")).toEqual([
      { math: true, s: "x^2" },
      { math: false, s: " 的導數是？" },
    ]);
    expect(splitMath("B. $2x$ 或 $$\\frac{1}{x}$$")).toEqual([
      { math: false, s: "B. " },
      { math: true, s: "2x" },
      { math: false, s: " 或 " },
      { math: true, s: "\\frac{1}{x}" },
    ]);
    expect(splitMath("價格 $5 和 $")).toEqual([
      { math: false, s: "價格 " },
      { math: true, s: "5 和" },
    ]);
    expect(splitMath("沒有公式")).toEqual([{ math: false, s: "沒有公式" }]);
  });
});
