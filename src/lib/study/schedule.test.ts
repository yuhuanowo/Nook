import { describe, expect, it } from "vitest";
import { isDue, localNow } from "./schedule";
import { BOX_DAYS, dueIn } from "./items";

const at = (iso: string) => Date.parse(iso);

describe("reminder timing", () => {
  it("works in the student's own time zone", () => {
    // 2026-12-13 13:30 UTC is 21:30 in Taipei (UTC+8), a Sunday
    expect(localNow(480, at("2026-12-13T13:30:00Z"))).toEqual({ day: "2026-12-13", hhmm: "21:30", weekday: 0 });
    expect(localNow(480, at("2026-12-13T16:30:00Z")).day).toBe("2026-12-14");
  });
  it("is due once the time has come, once a day, only when on", () => {
    const s = { kind: "daily_review" as const, enabled: true, time: "21:30", weekday: 0, tz: 480, lastDay: null };
    expect(isDue(s, at("2026-12-13T13:29:00Z"))).toBe(false);
    expect(isDue(s, at("2026-12-13T13:30:00Z"))).toBe(true);
    expect(isDue({ ...s, lastDay: "2026-12-13" }, at("2026-12-13T14:00:00Z"))).toBe(false);
    expect(isDue({ ...s, enabled: false }, at("2026-12-13T14:00:00Z"))).toBe(false);
  });
  it("the weekly check only on its weekday", () => {
    const s = { kind: "weekly_plan" as const, enabled: true, time: "20:00", weekday: 0, tz: 480, lastDay: null };
    expect(isDue(s, at("2026-12-13T12:30:00Z"))).toBe(true); // Sunday 20:30 in Taipei
    expect(isDue(s, at("2026-12-14T12:30:00Z"))).toBe(false); // Monday
  });
});

describe("spaced repetition", () => {
  it("1, 3, 7, 14 days by box, staying at 14", () => {
    const now = 0;
    expect(BOX_DAYS).toEqual([1, 3, 7, 14]);
    expect(dueIn(0, now)).toBe(86_400_000);
    expect(dueIn(2, now)).toBe(7 * 86_400_000);
    expect(dueIn(9, now)).toBe(14 * 86_400_000);
  });
});
