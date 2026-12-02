import { describe, expect, it } from "vitest";
import { addDays, bestHour, bySubject, heatmap, lastNDays, minutesByDay, streak, todayStats } from "./aggregate";

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const focus = (end: number, mins = 25, subjectId: string | null = null) => ({
  phase: "focus" as const,
  startedAt: end - mins * 60_000,
  endedAt: end,
  durationMs: mins * 60_000,
  subjectId,
});

describe("aggregate", () => {
  it("addDays crosses month and year boundaries", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("minutesByDay uses local day and ignores breaks", () => {
    const m = minutesByDay([
      focus(at(2026, 5, 1, 23, 50), 25),
      focus(at(2026, 5, 2, 0, 10), 25),
      { ...focus(at(2026, 5, 2, 1), 5), phase: "short" },
    ]);
    expect(m.get("2026-05-01")).toBe(25);
    expect(m.get("2026-05-02")).toBe(25);
  });

  it("streak across a month boundary", () => {
    const m = minutesByDay([focus(at(2026, 4, 29)), focus(at(2026, 4, 30)), focus(at(2026, 5, 1)), focus(at(2026, 5, 2))]);
    expect(streak(m, "2026-05-02")).toBe(4);
    expect(streak(m, "2026-05-03")).toBe(4); // today empty, yesterday counts
    expect(streak(m, "2026-05-04")).toBe(0);
  });

  it("streak breaks on a gap", () => {
    const m = minutesByDay([focus(at(2026, 5, 1)), focus(at(2026, 5, 3))]);
    expect(streak(m, "2026-05-03")).toBe(1);
  });

  it("lastNDays is ascending and zero-filled", () => {
    const m = minutesByDay([focus(at(2026, 3, 1), 30)]);
    const r = lastNDays(m, 3, "2026-03-02");
    expect(r.map((x) => x.day)).toEqual(["2026-02-28", "2026-03-01", "2026-03-02"]);
    expect(r.map((x) => x.minutes)).toEqual([0, 30, 0]);
  });

  it("todayStats counts pomodoros and minutes", () => {
    const s = [focus(at(2026, 5, 2, 9)), focus(at(2026, 5, 2, 10), 30), focus(at(2026, 5, 1, 10))];
    expect(todayStats(s, "2026-05-02")).toEqual({ minutes: 55, pomodoros: 2 });
  });

  it("heatmap is 53x7, ends in today's week, buckets levels", () => {
    const today = "2026-12-02"; // Wednesday
    const m = new Map([["2026-12-02", 130], ["2026-12-01", 30], ["2026-11-30", 10]]);
    const g = heatmap(m, today);
    expect(g).toHaveLength(53);
    expect(g.every((c) => c.length === 7)).toBe(true);
    const last = g[52];
    expect(last[0].day).toBe("2026-11-29"); // Sunday
    expect(last[3]).toMatchObject({ day: "2026-12-02", level: 4, future: false });
    expect(last[2].level).toBe(2);
    expect(last[1].level).toBe(1);
    expect(last[4].future).toBe(true);
    expect(g[0][0].day).toBe(addDays("2026-11-29", -52 * 7));
  });

  it("bySubject sorts and filters by range", () => {
    const r = bySubject(
      [focus(at(2026, 5, 2), 25, "a"), focus(at(2026, 5, 2), 50, "b"), focus(at(2026, 4, 1), 99, "a")],
      "2026-05-01",
    );
    expect(r).toEqual([
      { subjectId: "b", minutes: 50 },
      { subjectId: "a", minutes: 25 },
    ]);
  });

  it("bestHour spreads minutes across hours", () => {
    const h = bestHour([focus(at(2026, 5, 2, 10, 10), 25), focus(at(2026, 5, 3, 10, 40), 25)]);
    expect(h?.hour).toBe(10);
    expect(bestHour([])).toBeNull();
  });
});
