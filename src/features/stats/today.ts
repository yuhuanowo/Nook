"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useRoomPrefs } from "@/features/room/store";
import { focusedMs, useTimer } from "@/features/timer/store";
import { getDb } from "@/lib/db/local";
import { studyDay } from "@/lib/db/types";
import { minutesPerDay, todayStats } from "./aggregate";

/**
 * Today's focus as it stands: what is recorded, plus the part of a focus running now (YPT shows the day's total
 * moving while you study), against the daily goal (Settings → 統計). The today ring, the stats and the focus page
 * read this.
 */
export function useTodayFocus() {
  const goal = useRoomPrefs((s) => s.dailyGoalMin);
  const t = useTimer();
  const running = t.status === "running" && t.phase === "focus";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // a running focus moves the total each 15 s; otherwise the day turning over is all that changes it
    const id = window.setInterval(() => setNow(Date.now()), running ? 15_000 : 60_000);
    return () => window.clearInterval(id);
  }, [running]);
  const today = studyDay(now);
  // two days back: a focus that started before midnight and ended today counts its part today
  const since = now - 2 * 86_400_000;
  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [Math.floor(since / 3_600_000)]);
  const recorded = todayStats(
    (rows ?? []).filter((x) => x.deletedAt == null),
    today,
  );
  let live = 0;
  if (t.phase === "focus" && t.startedAt && t.status !== "idle") {
    const ms = focusedMs(t, now);
    for (const [day, m] of minutesPerDay({ phase: "focus", startedAt: t.startedAt, endedAt: now, durationMs: ms, subjectId: null })) if (day === today) live += m;
  }
  const minutes = recorded.minutes + live;
  return { minutes, pomodoros: recorded.pomodoros, goal, progress: goal > 0 ? minutes / goal : 0, ready: rows !== undefined };
}

/** The same total, once, outside React (a study room's heartbeat): recorded today plus the focus running now. */
export async function todayFocusMinutes(now = Date.now()): Promise<number> {
  const today = studyDay(now);
  const rows = await getDb()
    .sessions.where("startedAt")
    .aboveOrEqual(now - 2 * 86_400_000)
    .toArray();
  let minutes = todayStats(
    rows.filter((x) => x.deletedAt == null),
    today,
  ).minutes;
  const t = useTimer.getState();
  if (t.phase === "focus" && t.startedAt && t.status !== "idle")
    for (const [day, m] of minutesPerDay({ phase: "focus", startedAt: t.startedAt, endedAt: now, durationMs: focusedMs(t, now), subjectId: null })) if (day === today) minutes += m;
  return minutes;
}
