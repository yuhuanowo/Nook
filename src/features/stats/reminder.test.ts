import { describe, expect, it } from "vitest";
import { reminderDue } from "./reminder";

describe("the plain study reminder", () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 16, h, m);
  it("is due from its time on, once a day, only while the goal isn't reached", () => {
    expect(reminderDue("20:00", at(19, 59), 0, 60, null, "2026-12-16")).toBe(false);
    expect(reminderDue("20:00", at(20, 0), 0, 60, null, "2026-12-16")).toBe(true);
    expect(reminderDue("20:00", at(22, 30), 45, 60, "2026-12-15", "2026-12-16")).toBe(true);
    expect(reminderDue("20:00", at(22, 30), 45, 60, "2026-12-16", "2026-12-16")).toBe(false); // said today
    expect(reminderDue("20:00", at(22, 30), 60, 60, null, "2026-12-16")).toBe(false); // reached
    expect(reminderDue(null, at(22, 30), 0, 60, null, "2026-12-16")).toBe(false); // off
  });
});
