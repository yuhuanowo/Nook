import { describe, expect, it } from "vitest";
import { badgeFor } from "./useAppBadge";

describe("the app icon's badge", () => {
  it("counts a running focus down in whole minutes, rounded up", () => {
    const run = { phase: "focus", status: "running", mode: "pomodoro" };
    expect(badgeFor(run, 25 * 60_000)).toBe(25);
    expect(badgeFor(run, 24 * 60_000 + 1)).toBe(25);
    expect(badgeFor(run, 30_000)).toBe(1);
    expect(badgeFor(run, 0)).toBe(1);
  });
  it("says nothing on a break, paused, idle or with a stopwatch", () => {
    expect(badgeFor({ phase: "short", status: "running", mode: "pomodoro" }, 60_000)).toBeNull();
    expect(badgeFor({ phase: "focus", status: "paused", mode: "pomodoro" }, 60_000)).toBeNull();
    expect(badgeFor({ phase: "focus", status: "idle", mode: "pomodoro" }, 60_000)).toBeNull();
    expect(badgeFor({ phase: "focus", status: "running", mode: "stopwatch" }, 60_000)).toBeNull();
  });
});
