import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChoiceCard } from "../primitives/choice-card";
import { SegmentedMultiSelect } from "../primitives/segmented-select";

describe("SegmentedMultiSelect", () => {
  const options = [
    { value: 1, label: "Mon" },
    { value: 2, label: "Tue" },
    { value: 3, label: "Wed" },
  ];
  it("shows every chosen segment as pressed and toggles them independently", () => {
    const onChange = vi.fn();
    render(<SegmentedMultiSelect label="Repeat on" options={options} value={[1, 3]} onChange={onChange} />);
    expect(screen.getByRole("group", { name: "Repeat on" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mon" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Tue" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Tue" }));
    expect(onChange).toHaveBeenLastCalledWith([1, 3, 2]);
    fireEvent.click(screen.getByRole("button", { name: "Mon" }));
    expect(onChange).toHaveBeenLastCalledWith([3]);
  });
  it("ignores clicks while disabled", () => {
    const onChange = vi.fn();
    render(<SegmentedMultiSelect options={options} value={[]} onChange={onChange} disabled />);
    fireEvent.click(screen.getByRole("button", { name: "Mon" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("ChoiceCard text", () => {
  it("lets the title and note wrap to two lines instead of cutting to one", () => {
    render(<ChoiceCard title="LXGW WenKai" description="Clean and crisp, for reading" />);
    const title = screen.getByText("LXGW WenKai");
    const note = screen.getByText("Clean and crisp, for reading");
    for (const el of [title, note]) {
      expect(el.className).toContain("line-clamp-2");
      expect(el.className).not.toMatch(/\btruncate\b/);
      expect(el.className).not.toMatch(/(^|\s)block(\s|$)/);
    }
  });
});
