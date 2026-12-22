import { beforeEach, describe, expect, it } from "vitest";
import { setRestDaysPerWeek, setStudyDayStart } from "@/lib/db/types";
import { achievements, bestStreak } from "./achievements";
import { streak } from "./aggregate";

const at = (d: number, h = 12, m = 0) => new Date(2026, 11, d, h, m).getTime();
const focus = (end: number, mins = 25) => ({ phase: "focus" as const, startedAt: end - mins * 60_000, endedAt: end, durationMs: mins * 60_000, subjectId: null, pomodoro: true, deletedAt: null });
const days = (...ds: string[]) => new Map(ds.map((d) => [d, 30]));

describe("streaks with rest days", () => {
  beforeEach(() => {
    setStudyDayStart(0);
    setRestDaysPerWeek(0);
  });
  it("one missed day breaks it, unless the week still has a rest day", () => {
    // Wed 16, Tue 15, (Mon 14 missed), Sun 13, Sat 12
    const byDay = days("2026-12-16", "2026-12-15", "2026-12-13", "2026-12-12");
    expect(streak(byDay, "2026-12-16")).toBe(2);
    expect(streak(byDay, "2026-12-16", 1)).toBe(4); // Monday is the 14th–20th week's rest day
  });
  it("rest days are counted per week (Monday to Sunday), and don't count as days studied", () => {
    // two misses in the same week with one rest allowed: stops at the second
    const byDay = days("2026-12-17", "2026-12-15", "2026-12-12");
    expect(streak(byDay, "2026-12-17", 1)).toBe(2);
    expect(streak(byDay, "2026-12-17", 2)).toBe(3);
  });
  it("the setting is read when none is passed", () => {
    setRestDaysPerWeek(1);
    expect(streak(days("2026-12-16", "2026-12-14"), "2026-12-16")).toBe(2);
  });
});

describe("achievements", () => {
  beforeEach(() => setStudyDayStart(0));
  it("work out from the records, with how far along each is", () => {
    const sessions = [focus(at(10, 6, 50)), focus(at(11), 130), focus(at(12)), { ...focus(at(13)), deletedAt: 1 }];
    const got = Object.fromEntries(achievements(sessions, 30).map((a) => [a.id, a]));
    expect(got.first.earned).toBe(true);
    expect(got.earlyBird.earned).toBe(true); // began 06:25
    expect(got.marathon).toMatchObject({ earned: true, have: 120, need: 120 });
    expect(got.streak7).toMatchObject({ earned: false, have: 3, need: 7 }); // the 13th was deleted
    expect(got.hours10).toMatchObject({ earned: false, have: 3 }); // 25 + 130 + 25 minutes
    expect(got.goal7).toMatchObject({ have: 1 }); // only the 130-minute day reached 30
  });
  it("the best streak is the longest run ever", () => {
    expect(bestStreak(days("2026-12-01", "2026-12-02", "2026-12-03", "2026-12-10", "2026-12-11"))).toBe(3);
  });
  it("a rest day that keeps the streak going now keeps it going in the best one too", () => {
    const d = days("2026-12-01", "2026-12-02", "2026-12-04", "2026-12-05");
    expect(streak(d, "2026-12-05", 1)).toBe(4);
    expect(bestStreak(d, 1)).toBe(4);
    expect(bestStreak(d, 0)).toBe(2);
  });
});
