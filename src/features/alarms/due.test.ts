import { describe, expect, it } from "vitest";
import { nextOccurrence, occurrences, parseHHMM } from "./due";

const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo - 1, d, h, mi).getTime();

describe("alarms", () => {
  it("parses wall-clock times", () => {
    expect(parseHHMM("7:05")).toEqual([7, 5]);
    expect(parseHHMM("24:00")).toBeNull();
    expect(parseHHMM("abc")).toBeNull();
  });

  it("a one-off fires once, after it was armed", () => {
    const a = { id: "a", time: "07:30", days: [], on: true, armedAt: at(2026, 12, 6, 20, 0) };
    // the page was closed overnight: found on return
    expect(occurrences(a, at(2026, 12, 6, 20, 0), at(2026, 12, 7, 9, 0))).toEqual([at(2026, 12, 7, 7, 30)]);
    // armed after today's 07:30 → tomorrow's
    expect(nextOccurrence(a, at(2026, 12, 6, 20, 0))).toBe(at(2026, 12, 7, 7, 30));
  });

  it("repeats only on its weekdays", () => {
    // 2026-12-07 is a Monday
    const a = { id: "a", time: "08:00", days: [1, 3], on: true, armedAt: 0 };
    const r = occurrences(a, at(2026, 12, 6, 0, 0), at(2026, 12, 13, 0, 0));
    expect(r).toEqual([at(2026, 12, 7, 8, 0), at(2026, 12, 9, 8, 0)]);
  });

  it("is quiet when switched off or the window is empty", () => {
    const a = { id: "a", time: "08:00", days: [], on: false, armedAt: 0 };
    expect(occurrences(a, 0, Date.now())).toEqual([]);
    expect(occurrences({ ...a, on: true }, 10, 10)).toEqual([]);
  });

  it("the boundary minute belongs to the later window", () => {
    const a = { id: "a", time: "08:00", days: [0, 1, 2, 3, 4, 5, 6], on: true, armedAt: 0 };
    const t = at(2026, 12, 7, 8, 0);
    expect(occurrences(a, t - 1000, t)).toEqual([t]);
    expect(occurrences(a, t, t + 1000)).toEqual([]);
  });
});
