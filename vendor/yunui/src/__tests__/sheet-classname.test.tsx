import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sheet } from "../primitives/sheet";

describe("Sheet className", () => {
  it("adds the host's classes to the panel (e.g. a wider drawer)", async () => {
    render(
      <Sheet open onClose={() => {}} title="Detail" className="w-[min(480px,calc(100vw-1.5rem))] max-w-none">
        <p>body</p>
      </Sheet>,
    );
    const panel = await screen.findByRole("dialog");
    expect(panel.className).toContain("w-[min(480px,calc(100vw-1.5rem))]");
    expect(panel.className).toContain("max-w-none");
  });
});
