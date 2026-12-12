import { render } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { useAnchoredPosition } from "../lib/use-anchored-position";

const rect = (left: number, width: number, top = 500, height = 30) => ({ left, right: left + width, width, top, bottom: top + height, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

describe("useAnchoredPosition boundary", () => {
  it("keeps the panel inside a boundary element, not just the viewport", () => {
    let shift = 0;
    function Host() {
      const box = useRef<HTMLDivElement>(null);
      const panel = useRef<HTMLDivElement>(null);
      shift = useAnchoredPosition(true, panel, { gutter: 8, boundary: box }).shift;
      return (
        <div ref={box} data-box>
          <div style={{ position: "relative" }} data-anchor>
            <div ref={panel} data-panel style={{ position: "absolute" }} />
          </div>
        </div>
      );
    }
    // the panel (256 wide) opens at x=400 inside a 520-wide box starting at x=16: it must move left to end at 528
    const orig = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-box")) return rect(16, 520);
      if (this.hasAttribute("data-anchor")) return rect(400, 120);
      return orig.call(this);
    });
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentElement; } });
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return this.hasAttribute("data-panel") ? 256 : 0; } });
    render(<Host />);
    expect(shift).toBe(16 + 520 - 8 - (400 + 256));
    vi.restoreAllMocks();
  });
});
