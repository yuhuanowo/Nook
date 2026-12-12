import { describe, expect, it } from "vitest";
import { plain } from "./LibraryPanel";

describe("snippet text", () => {
  it("drops Markdown marks and reads LaTeX as symbols", () => {
    expect(plain("# 第三章\n- 若 $f'(x) > 0$，則遞增")).toBe("第三章\n• 若 f'(x) > 0，則遞增");
    expect(plain("$$f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}$$")).toBe("f'(x) = lim[h → 0] (f(x+h) - f(x))/(h)");
    expect(plain("| 函數 | 導數 |\n| --- | --- |\n| $\\sin x$ | $\\cos x$ |")).toBe("函數 導數\nsin x cos x");
  });
});
