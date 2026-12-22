import { describe, expect, it } from "vitest";
import { makeCode, normaliseCode, studyBounds, weekStart } from "./code";

describe("social codes", () => {
  it("makes unambiguous codes and reads what people type", () => {
    const c = makeCode();
    expect(c).toMatch(/^[2-9A-HJ-KMNP-Z]{8}$/);
    expect(normaliseCode(" ab-cd 23 ")).toBe("ABCD23");
  });
  it("weeks start on Monday 00:00 local time", () => {
    // Wed 2026-12-02 15:00 +08:00 → Mon 2026-11-30 00:00 +08:00
    const wed = Date.parse("2026-12-02T15:00:00+08:00");
    expect(weekStart(wed, 480)).toBe(Date.parse("2026-11-30T00:00:00+08:00"));
    // Monday 00:30 belongs to that Monday; Sunday 23:59 to the week before
    expect(weekStart(Date.parse("2026-11-30T00:30:00+08:00"), 480)).toBe(Date.parse("2026-11-30T00:00:00+08:00"));
    expect(weekStart(Date.parse("2026-11-29T23:59:00+08:00"), 480)).toBe(Date.parse("2026-11-23T00:00:00+08:00"));
  });
});

describe("study-day bounds for rankings", () => {
  // Taipei (UTC+8), the day turning at 04:00
  const at = (iso: string) => new Date(iso).getTime();
  it("today, the week from Monday and the month all start at the day's turn", () => {
    // Wednesday 2026-12-16 15:00 Taipei
    const b = studyBounds(at("2026-12-16T15:00:00+08:00"), 480, 4);
    expect(b.today).toBe(at("2026-12-16T04:00:00+08:00"));
    expect(b.week).toBe(at("2026-12-14T04:00:00+08:00"));
    expect(b.month).toBe(at("2026-12-01T04:00:00+08:00"));
  });
  it("before the day's turn it is still the day before (and the week and month it belongs to)", () => {
    // Tuesday 2026-12-01 01:30 Taipei is still Monday 30 November's study day
    const b = studyBounds(at("2026-12-01T01:30:00+08:00"), 480, 4);
    expect(b.today).toBe(at("2026-11-30T04:00:00+08:00"));
    expect(b.week).toBe(at("2026-11-30T04:00:00+08:00"));
    expect(b.month).toBe(at("2026-11-01T04:00:00+08:00"));
  });
  it("a midnight turn is the calendar", () => {
    const b = studyBounds(at("2026-12-16T00:10:00+08:00"), 480, 0);
    expect(b.today).toBe(at("2026-12-16T00:00:00+08:00"));
  });
});
