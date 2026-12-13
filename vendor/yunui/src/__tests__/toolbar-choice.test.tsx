import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChoiceCard, IconButton, Toolbar } from "../index";
import { BarChart } from "../primitives/distribution-charts";

describe("IconButton pressed", () => {
  it("exposes toggle state through aria-pressed", () => {
    const { rerender } = render(<IconButton label="Tasks" icon={<span />} pressed={false} />);
    expect(screen.getByRole("button", { name: "Tasks" })).toHaveAttribute("aria-pressed", "false");
    rerender(<IconButton label="Tasks" icon={<span />} pressed />);
    expect(screen.getByRole("button", { name: "Tasks" })).toHaveAttribute("aria-pressed", "true");
  });

  it("omits aria-pressed when not a toggle", () => {
    render(<IconButton label="Close" icon={<span />} />);
    expect(screen.getByRole("button", { name: "Close" })).not.toHaveAttribute("aria-pressed");
  });
});

describe("Toolbar", () => {
  it("is a named toolbar and moves focus with arrow keys, Home and End", () => {
    render(
      <Toolbar label="Tools">
        <button>One</button>
        <button>Two</button>
        <button disabled>Off</button>
        <button>Three</button>
      </Toolbar>,
    );
    const bar = screen.getByRole("toolbar", { name: "Tools" });
    expect(bar).toHaveAttribute("aria-orientation", "horizontal");
    const [one, two, , three] = screen.getAllByRole("button");
    one.focus();
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(two).toHaveFocus();
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(three).toHaveFocus(); // skips the disabled control
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(one).toHaveFocus(); // wraps
    fireEvent.keyDown(bar, { key: "End" });
    expect(three).toHaveFocus();
    fireEvent.keyDown(bar, { key: "Home" });
    expect(one).toHaveFocus();
  });

  it("uses vertical arrows when vertical and respects a host handler that prevents default", () => {
    const host = vi.fn((e: React.KeyboardEvent) => e.preventDefault());
    render(
      <Toolbar label="Side" orientation="vertical" onKeyDown={host}>
        <button>A</button>
        <button>B</button>
      </Toolbar>,
    );
    const [a] = screen.getAllByRole("button");
    a.focus();
    fireEvent.keyDown(screen.getByRole("toolbar"), { key: "ArrowDown" });
    expect(host).toHaveBeenCalled();
    expect(a).toHaveFocus();
  });
});

describe("ChoiceCard", () => {
  it("is a toggle button labelled by its title", () => {
    const pick = vi.fn();
    render(<ChoiceCard title="Rainy window" description="CC0" selected onClick={pick} media={<img alt="" src="x.png" />} />);
    const card = screen.getByRole("button", { name: /Rainy window/ });
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(card).toHaveAttribute("type", "button");
    fireEvent.click(card);
    expect(pick).toHaveBeenCalledOnce();
  });

  it("lets the description wrap to two lines instead of cutting it to one", () => {
    render(<ChoiceCard title="Lava lamp" description="Sticky warm colours slowly rising and falling" />);
    const note = screen.getByText(/Sticky warm/);
    expect(note.className).toMatch(/line-clamp-2/);
    expect(note.className).not.toMatch(/\btruncate\b/);
  });
});

describe("BarChart layout", () => {
  it("does not render a separate y-axis next to per-bar values", () => {
    const { container } = render(
      <BarChart ariaLabel="Minutes" data={[{ id: "a", label: "Mon", value: 75 }, { id: "b", label: "Tue", value: 50 }]} formatValue={(v) => `${v} min`} />,
    );
    // each value appears once (on its bar), not again as an axis maximum
    expect(screen.getAllByText("75 min")).toHaveLength(1);
    expect(container.textContent).not.toMatch(/^0/);
  });

  it("never truncates compact axis labels (a narrow column spills into the gap)", () => {
    render(<BarChart density="compact" ariaLabel="Week" data={[{ id: "w", label: "Wed", value: 3 }]} />);
    const label = screen.getByText("Wed");
    expect(label.className).not.toMatch(/truncate/);
    expect(label.className).toMatch(/whitespace-nowrap/);
  });
});

import { PaletteSwatches } from "../index";

describe("PaletteSwatches", () => {
  it("is a radio group; arrows move and select", () => {
    const pick = vi.fn();
    render(<PaletteSwatches label="Accent" value="blue" onChange={pick} palettes={["red", "blue", "green"]} names={{ blue: "Blue" }} />);
    expect(screen.getByRole("radiogroup", { name: "Accent" })).toBeInTheDocument();
    const blue = screen.getByRole("radio", { name: "Blue" });
    expect(blue).toHaveAttribute("aria-checked", "true");
    expect(blue).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: "red" })).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(blue, { key: "ArrowRight" });
    expect(pick).toHaveBeenLastCalledWith("green");
    fireEvent.keyDown(blue, { key: "ArrowLeft" });
    expect(pick).toHaveBeenLastCalledWith("red");
  });
});

import { ToolbarItem } from "../index";

describe("ToolbarItem", () => {
  it("icon-only items are named by label; segments show it as text", () => {
    render(
      <Toolbar label="Bar">
        <ToolbarItem label="Tasks" icon={<svg />} pressed />
        <ToolbarItem label="Focus" icon={<svg />} showLabel />
        <ToolbarItem label="Start" emphasis showLabel />
      </Toolbar>,
    );
    expect(screen.getByRole("button", { name: "Tasks" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Focus" })).toHaveTextContent("Focus");
    expect(screen.getByRole("button", { name: "Focus" })).not.toHaveAttribute("aria-pressed");
    expect(screen.getByRole("button", { name: "Start" }).className).toMatch(/bg-foreground/);
  });
});
