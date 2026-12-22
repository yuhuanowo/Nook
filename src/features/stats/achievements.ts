import { addDays, isPomodoro, minutesByDay, streak } from "./aggregate";
import type { FocusSession } from "@/lib/db/types";

/*
 * Achievements (YPT's badges), worked out from the records each time — nothing extra is stored, so a record
 * corrected or deleted moves them too. Each says how far along it is. None rewards studying through the night.
 */

export type AchievementId = "first" | "hours10" | "hours50" | "hours100" | "hours500" | "streak7" | "streak30" | "streak100" | "pomodoros100" | "earlyBird" | "marathon" | "goal7";

export interface Achievement {
  id: AchievementId;
  earned: boolean;
  have: number;
  need: number;
}

type Sess = Pick<FocusSession, "phase" | "startedAt" | "endedAt" | "durationMs" | "subjectId" | "pomodoro" | "deletedAt">;

/** The longest run of days studied, ever. Given the same rest days as the run going on now, it is never the shorter of the two. */
export function bestStreak(byDay: Map<string, number>, rest?: number): number {
  let best = 0;
  // looked at from the last day of each stretch: what came before it is counted from there
  for (const [d, m] of byDay) if (m > 0 && !((byDay.get(addDays(d, 1)) ?? 0) > 0)) best = Math.max(best, streak(byDay, d, rest));
  return best;
}

export function achievements(sessions: Sess[], dailyGoalMin: number): Achievement[] {
  const focus = sessions.filter((s) => s.deletedAt == null && s.phase === "focus");
  const byDay = minutesByDay(focus);
  const hours = focus.reduce((n, s) => n + s.durationMs, 0) / 3_600_000;
  const pomodoros = focus.filter(isPomodoro).length;
  const longest = focus.reduce((n, s) => Math.max(n, s.durationMs), 0) / 60_000;
  const early = focus.some((s) => new Date(Math.min(s.startedAt, s.endedAt - s.durationMs)).getHours() < 7 && new Date(s.startedAt).getHours() >= 4);
  const goalDays = [...byDay.values()].filter((m) => dailyGoalMin > 0 && m >= dailyGoalMin).length;
  const run = bestStreak(byDay, 0); // 不斷 means no day missed: rest days don't count here
  const a = (id: AchievementId, have: number, need: number): Achievement => ({ id, earned: have >= need, have: Math.min(have, need), need });
  return [
    a("first", focus.length, 1),
    a("hours10", Math.floor(hours), 10),
    a("hours50", Math.floor(hours), 50),
    a("hours100", Math.floor(hours), 100),
    a("hours500", Math.floor(hours), 500),
    a("streak7", run, 7),
    a("streak30", run, 30),
    a("streak100", run, 100),
    a("pomodoros100", pomodoros, 100),
    a("earlyBird", early ? 1 : 0, 1),
    a("marathon", Math.floor(longest), 120),
    a("goal7", goalDays, 7),
  ];
}
