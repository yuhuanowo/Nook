import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sheet } from "../primitives/sheet";

describe("Sheet initial focus", () => {
  it("focuses the panel, not the close button, when it opens", async () => {
    render(
      <Sheet open onClose={() => {}} title="t" closeLabel="close">
        <button>inside</button>
      </Sheet>,
    );
    const dialog = await screen.findByRole("dialog");
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(document.activeElement).toBe(dialog);
    expect(screen.getByRole("button", { name: "close" })).not.toBe(document.activeElement);
  });
});
