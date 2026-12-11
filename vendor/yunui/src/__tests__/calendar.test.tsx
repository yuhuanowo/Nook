import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Calendar, calendarDay } from "../primitives/calendar";
import { EmptyState, Slider } from "../primitives";

const base = { month: "2026-12-11", today: "2026-12-11", onMonthChange: () => {} };

describe("Calendar", () => {
  it("draws whole weeks for the month, Monday first by default", () => {
    render(<Calendar {...base} />);
    const days = screen.getAllByRole("gridcell");
    expect(days.length % 7).toBe(0);
    // December 2026 starts on a Tuesday: the grid opens on Monday 30 November
    expect(days[0]).toHaveTextContent("30");
    expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent("M");
  });

  it("picks a day with a click; today is marked aria-current=date", async () => {
    const onSelect = vi.fn();
    render(<Calendar {...base} onSelect={onSelect} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "2026-12-24" }));
    expect(onSelect).toHaveBeenCalledWith("2026-12-24");
    expect(screen.getByRole("button", { name: "2026-12-11" })).toHaveAttribute("aria-current", "date");
  });

  it("moves months with the arrows, and offers Today only away from this month", async () => {
    const onMonthChange = vi.fn();
    const { rerender } = render(<Calendar {...base} onMonthChange={onMonthChange} />);
    expect(screen.queryByRole("button", { name: "Today" })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Next month" }));
    expect(onMonthChange).toHaveBeenCalledWith("2027-01-11");
    rerender(<Calendar {...base} month="2027-01-11" onMonthChange={onMonthChange} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Today" }));
    expect(onMonthChange).toHaveBeenLastCalledWith("2026-12-11");
  });

  it("one Tab stop; arrow keys move the focus, PageDown a month, Enter picks", async () => {
    const onSelect = vi.fn();
    const onMonthChange = vi.fn();
    render(<Calendar {...base} selected="2026-12-11" onSelect={onSelect} onMonthChange={onMonthChange} />);
    const tabbable = screen.getAllByRole("button").filter((b) => b.getAttribute("tabindex") === "0");
    expect(tabbable.map((b) => b.getAttribute("aria-label"))).toEqual(["2026-12-11"]);
    const user = userEvent.setup();
    screen.getByRole("button", { name: "2026-12-11" }).focus();
    await user.keyboard("{ArrowRight}{ArrowDown}");
    expect(document.activeElement).toHaveAttribute("aria-label", "2026-12-19");
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith("2026-12-19");
    await user.keyboard("{PageDown}");
    expect(onMonthChange).toHaveBeenCalledWith("2027-01-19");
  });

  it("shows marks as dots and names days through labels; every string is replaceable", () => {
    render(
      <Calendar
        {...base}
        marks={{ "2026-12-20": ["red", "blue"] }}
        weekdays={["日", "一", "二", "三", "四", "五", "六"]}
        formatMonth={(y, m) => `${y} 年 ${m} 月`}
        labels={{ previous: "上個月", next: "下個月", today: "今天", grid: "月曆", day: (d, n) => `${d}${n ? `，${n} 件事` : ""}` }}
        month="2026-12-11"
      />,
    );
    expect(screen.getByText("2026 年 12 月")).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "月曆" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上個月" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2026-12-20，2 件事" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent("一");
  });

  it("week view draws one row around the given day", () => {
    render(<Calendar {...base} view="week" />);
    expect(screen.getAllByRole("gridcell")).toHaveLength(7);
    expect(screen.getByRole("button", { name: "Next week" })).toBeInTheDocument();
  });

  it("day helpers stay on local calendar dates", () => {
    expect(calendarDay.addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(calendarDay.addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("EmptyState compact", () => {
  it("fits a small card: left aligned, title and description", () => {
    render(<EmptyState size="compact" title="Nothing yet" description="Add one" />);
    expect(screen.getByRole("heading", { name: "Nothing yet" })).toBeInTheDocument();
    expect(screen.getByText("Add one")).toBeInTheDocument();
  });
});

describe("Slider size", () => {
  it("sm draws a thin track and a small thumb, still named", () => {
    const { container } = render(<Slider size="sm" label="Position" defaultValue={[30]} max={100} />);
    expect(screen.getByRole("slider", { name: "Position" }).className).toContain("size-3");
    expect(container.querySelector("[data-size=sm]")).toBeTruthy();
  });
});
