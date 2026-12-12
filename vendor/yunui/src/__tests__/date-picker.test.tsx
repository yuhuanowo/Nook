import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Calendar } from "../primitives/calendar";
import { DatePicker } from "../primitives/date-picker";

describe("Calendar disabled days", () => {
  it("shows them but never picks them, by click or keyboard", async () => {
    const onSelect = vi.fn();
    render(<Calendar month="2026-12-11" today="2026-12-11" onMonthChange={() => {}} onSelect={onSelect} disabled={(d) => d < "2026-12-11"} />);
    const before = screen.getByRole("button", { name: "2026-12-10" });
    expect(before).toHaveAttribute("aria-disabled", "true");
    const user = userEvent.setup();
    await user.click(before);
    before.focus();
    await user.keyboard("{Enter}");
    expect(onSelect).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "2026-12-12" }));
    expect(onSelect).toHaveBeenCalledWith("2026-12-12");
  });
});

function Field(props: { initial?: string; min?: string; clearable?: boolean; onChange?: (v: string) => void }) {
  const [v, setV] = useState(props.initial ?? "");
  return (
    <DatePicker
      aria-label="When"
      placeholder="Pick a day"
      value={v}
      min={props.min}
      clearable={props.clearable}
      formatValue={(d) => `day ${d}`}
      onChange={(x) => {
        setV(x);
        props.onChange?.(x);
      }}
    />
  );
}

describe("DatePicker", () => {
  it("shows the placeholder, opens the calendar, picks a day and closes", async () => {
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);
    const field = screen.getByRole("button", { name: "When" });
    expect(field).toHaveTextContent("Pick a day");
    const user = userEvent.setup();
    await user.click(field);
    expect(screen.getByRole("grid")).toBeInTheDocument();
    const firstInMonth = screen.getAllByRole("button").find((b) => /-01$/.test(b.getAttribute("aria-label") ?? ""))!;
    await user.click(firstInMonth);
    expect(onChange).toHaveBeenCalledWith(firstInMonth.getAttribute("aria-label"));
    expect(screen.queryByRole("grid")).toBeNull();
    expect(field).toHaveTextContent(`day ${firstInMonth.getAttribute("aria-label")}`);
  });

  it("opens on the value's month and refuses days before min", async () => {
    const onChange = vi.fn();
    render(<Field initial="2027-03-15" min="2027-03-10" onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "When" }));
    // the value's month, with the value selected
    expect(screen.getByRole("button", { name: "2027-03-15" }).closest("[role=gridcell]")).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "2027-03-09" }));
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "2027-03-20" }));
    expect(onChange).toHaveBeenCalledWith("2027-03-20");
  });

  it("clearable: the ✕ empties it", async () => {
    const onChange = vi.fn();
    render(<Field initial="2027-03-15" clearable onChange={onChange} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenCalledWith("");
    expect(screen.getByRole("button", { name: "When" })).toHaveTextContent("Pick a day");
  });
});
