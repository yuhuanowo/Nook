import { describe, expect, it } from "vitest";
import { makeCode, normaliseCode, weekStart } from "./code";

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
