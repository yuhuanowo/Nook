import { describe, expect, it } from "vitest";
import { daysUntil } from "./types";

describe("days until an exam", () => {
  const exam = new Date(2026, 11, 30, 9, 0).getTime();
  it("counts calendar days, not hours", () => {
    expect(daysUntil(exam, new Date(2026, 11, 23, 8, 0).getTime())).toBe(7);
    expect(daysUntil(exam, new Date(2026, 11, 23, 23, 0).getTime())).toBe(7);
    expect(daysUntil(exam, new Date(2026, 11, 29, 23, 59).getTime())).toBe(1);
    expect(daysUntil(exam, new Date(2026, 11, 30, 1, 0).getTime())).toBe(0);
  });
});
