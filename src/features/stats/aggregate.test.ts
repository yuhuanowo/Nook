import { beforeEach, describe, expect, it } from "vitest";
import { setStudyDayStart } from "../../lib/db/types";
import { addDays, bestHour, breaksBetween, bySubject, heatmap, hourBuckets, lastNDays, minutesByDay, period, periodSummary, streak, subjectsIn, todayStats } from "./aggregate";

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const focus = (end: number, mins = 25, subjectId: string | null = null) => ({
  phase: "focus" as const,
  startedAt: end - mins * 60_000,
  endedAt: end,
  durationMs: mins * 60_000,
  subjectId,
});

describe("aggregate", () => {
  // these speak of calendar days: the study day turns at midnight (the room's default is 04:00, tested below)
  beforeEach(() => setStudyDayStart(0));

  it("addDays crosses month and year boundaries", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("minutesByDay uses local days, splits a focus across midnight, and ignores breaks", () => {
    // 23:25–23:50 on the 1st; 23:45–00:10 is 15 minutes on the 1st and 10 on the 2nd
    const m = minutesByDay([focus(at(2026, 5, 1, 23, 50), 25), focus(at(2026, 5, 2, 0, 10), 25), { ...focus(at(2026, 5, 2, 1), 5), phase: "short" }]);
    expect(m.get("2026-05-01")).toBe(40);
    expect(m.get("2026-05-02")).toBe(10);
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
    const m = new Map([
      ["2026-12-02", 130],
      ["2026-12-01", 30],
      ["2026-11-30", 10],
    ]);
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
    const r = bySubject([focus(at(2026, 5, 2), 25, "a"), focus(at(2026, 5, 2), 50, "b"), focus(at(2026, 4, 1), 99, "a")], "2026-05-01");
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

  it("counts every focus in minutes, only whole ones as pomodoros, and splits one across midnight", async () => {
    const { minutesPerDay } = await import("./aggregate");
    const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
    const sessions = [
      { phase: "focus" as const, startedAt: at(15, 9), endedAt: at(15, 9, 25), durationMs: 25 * 60_000, subjectId: null, pomodoro: true },
      { phase: "focus" as const, startedAt: at(15, 10), endedAt: at(15, 10, 12), durationMs: 12 * 60_000, subjectId: null, pomodoro: false },
      { phase: "focus" as const, startedAt: at(15, 11), endedAt: at(15, 11, 25), durationMs: 25 * 60_000, subjectId: null }, // before the field: a pomodoro
      { phase: "short" as const, startedAt: at(15, 12), endedAt: at(15, 12, 5), durationMs: 5 * 60_000, subjectId: null, pomodoro: true },
    ];
    expect(todayStats(sessions, "2026-12-15")).toEqual({ minutes: 62, pomodoros: 2 });
    // 23:30 → 00:30 with an hour focused: half on each day
    const late = { phase: "focus" as const, startedAt: at(15, 23, 30), endedAt: at(16, 0, 30), durationMs: 60 * 60_000, subjectId: null, pomodoro: false };
    expect(minutesPerDay(late)).toEqual([
      ["2026-12-15", 30],
      ["2026-12-16", 30],
    ]);
    expect(minutesByDay([late]).get("2026-12-16")).toBe(30);
  });

  it("with the day starting at 04:00, a late night counts for the evening it began", async () => {
    const { setStudyDayStart, studyDay } = await import("../../lib/db/types");
    const { minutesPerDay } = await import("./aggregate");
    setStudyDayStart(4);
    try {
      const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
      expect(studyDay(at(16, 1, 30))).toBe("2026-12-15");
      expect(studyDay(at(16, 4))).toBe("2026-12-16");
      // 23:00 → 02:00: all of it on the 15th; 03:00 → 05:00 splits at four
      expect(minutesPerDay({ phase: "focus", startedAt: at(15, 23), endedAt: at(16, 2), durationMs: 180 * 60_000, subjectId: null })).toEqual([["2026-12-15", 180]]);
      expect(minutesPerDay({ phase: "focus", startedAt: at(16, 3), endedAt: at(16, 5), durationMs: 120 * 60_000, subjectId: null })).toEqual([
        ["2026-12-15", 60],
        ["2026-12-16", 60],
      ]);
      const late = { phase: "focus" as const, startedAt: at(16, 0, 30), endedAt: at(16, 1, 30), durationMs: 60 * 60_000, subjectId: null, pomodoro: true };
      expect(todayStats([late], "2026-12-15")).toEqual({ minutes: 60, pomodoros: 1 });
    } finally {
      setStudyDayStart(0);
    }
  });

  it("a day's summary: stretches in order, first and last, the longest, and whole pomodoros", async () => {
    const { daySummary } = await import("./aggregate");
    const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
    const rows = [
      { phase: "focus" as const, startedAt: at(15, 14), endedAt: at(15, 14, 25), durationMs: 25 * 60_000, subjectId: "a", pomodoro: true },
      { phase: "focus" as const, startedAt: at(15, 9), endedAt: at(15, 10, 10), durationMs: 70 * 60_000, subjectId: null, pomodoro: false },
      { phase: "short" as const, startedAt: at(15, 14, 25), endedAt: at(15, 14, 30), durationMs: 5 * 60_000, subjectId: null },
      { phase: "focus" as const, startedAt: at(14, 9), endedAt: at(14, 9, 25), durationMs: 25 * 60_000, subjectId: null },
    ];
    const d = daySummary(rows, "2026-12-15");
    expect(d.stretches.map((x) => x.minutes)).toEqual([70, 25]);
    expect(d).toMatchObject({ minutes: 95, first: at(15, 9), last: at(15, 14, 25), longest: 70, pomodoros: 1 });
    expect(daySummary(rows, "2026-12-13")).toMatchObject({ minutes: 0, first: null, last: null, longest: 0 });
  });

  it("a stretch begun the day before: its longest is the part on this day, as the list shows", async () => {
    const { daySummary } = await import("./aggregate");
    const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
    // 22:00 to 10:00 next day (the day turns at midnight here), 120 minutes focused: 2 of its 12 hours were the day before (20 minutes there, 100 here)
    const rows = [{ phase: "focus" as const, startedAt: at(14, 22), endedAt: at(15, 10), durationMs: 120 * 60_000, subjectId: null }];
    const d = daySummary(rows, "2026-12-15");
    expect(d.minutes).toBeCloseTo(100, 0);
    expect(d.longest).toBeCloseTo(d.stretches[0].minutes, 5);
    expect(d.longest).toBeLessThan(120);
  });

  it("a week is Monday to Sunday; a month is the calendar month; both move by whole periods", () => {
    // 2026-12-16 is a Wednesday
    expect(period("week", "2026-12-16")).toMatchObject({ from: "2026-12-14", to: "2026-12-20" });
    expect(period("week", "2026-12-20")).toMatchObject({ from: "2026-12-14", to: "2026-12-20" }); // a Sunday ends its week
    expect(period("week", "2026-12-16", -1)).toMatchObject({ from: "2026-12-07", to: "2026-12-13" });
    expect(period("week", "2026-12-30", 1).days).toEqual(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"]);
    expect(period("month", "2026-12-16")).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(period("month", "2026-03-31", -1).days).toHaveLength(28);
    expect(period("month", "2028-03-01", -1).days).toHaveLength(29);
    expect(period("month", "2026-01-15", -1)).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
  });

  it("a period's summary: total, days studied, average over the days so far, and the period before", () => {
    const byDay = new Map([
      ["2026-12-07", 60],
      ["2026-12-14", 90],
      ["2026-12-15", 30],
      ["2026-12-21", 999], // next week: not counted
    ]);
    const w = periodSummary(byDay, "week", "2026-12-16");
    expect(w).toMatchObject({ minutes: 120, activeDays: 2, elapsed: 3, average: 40, previous: 60 });
    const last = periodSummary(byDay, "week", "2026-12-16", -1);
    expect(last).toMatchObject({ minutes: 60, elapsed: 7, activeDays: 1 });
  });

  it("subjects in a period split a focus across the day's turn, like the days", () => {
    // 23:50 on the 13th to 00:10 on the 14th: 10 minutes count for the week of the 14th
    const s = subjectsIn([focus(at(2026, 12, 14, 0, 10), 20, "math"), focus(at(2026, 12, 15, 10), 30, "eng"), focus(at(2026, 12, 21, 10), 30, "eng")], "2026-12-14", "2026-12-20");
    expect(s).toEqual([
      { subjectId: "eng", minutes: 30 },
      { subjectId: "math", minutes: 10 },
    ]);
  });

  it("the 24 hours: a focus spread over the hours it spans, only in the period asked", () => {
    const b = hourBuckets([focus(at(2026, 12, 15, 10, 30), 60), focus(at(2026, 12, 1, 22), 30)], "2026-12-14", "2026-12-20");
    expect(b[9]).toBe(30);
    expect(b[10]).toBe(30);
    expect(b[21]).toBe(0);
    expect(hourBuckets([focus(at(2026, 12, 1, 22), 30)])[21]).toBe(30);
  });

  it("breaks are the gaps between one focus and the next (a minute or more), not after the last", () => {
    const b = breaksBetween([focus(at(2026, 12, 15, 9), 25), focus(at(2026, 12, 15, 9, 35), 25), focus(at(2026, 12, 15, 9, 35), 10), focus(at(2026, 12, 15, 11), 25)]);
    // 9:00 end → 9:10 start: 10 min; 9:35 end → 10:35 start: 60 min; the overlapping one adds none
    expect(b.map((x) => Math.round(x.minutes))).toEqual([10, 60]);
  });
});
