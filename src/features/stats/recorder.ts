"use client";

import { useEffect } from "react";
import { incrementTaskDone, recordSession } from "@/lib/db/local";
import { timerEvents } from "@/features/timer/store";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";
import { studyDay } from "@/lib/db/types";
import { getDb } from "@/lib/db/local";
import { minutesPerDay, todayStats } from "./aggregate";

/**
 * Mount once (app shell). Keeps every stretch of focus as a FocusSession: a pomodoro that ran to its end, and
 * also one stopped, skipped or switched away from midway, or a stopwatch (`pomodoro: false`; its minutes count).
 */
export function useSessionRecorder() {
  useEffect(() => {
    return timerEvents.onRecord((s) => {
      void (async () => {
        try {
          const row = await recordSession({
            phase: s.phase,
            startedAt: s.startedAt,
            endedAt: s.endedAt,
            durationMs: s.durationMs,
            pomodoro: s.pomodoro,
            taskId: s.taskId ?? null,
            subjectId: s.subjectId ?? null,
            roomId: s.roomId ?? null,
            note: "",
            ...(s.leaves ? { leaves: s.leaves, awayMs: s.awayMs ?? 0 } : {}),
          });
          if (!row) return; // the room is open twice: the other tab has kept it
          // how often this focus was left, said once at its end
          if (s.phase === "focus" && s.leaves) toast.info(tr("stats")("away.summary", { n: s.leaves, dur: fmtAway(s.awayMs ?? 0) }));
          useRoomUi.setState({ lastFocusSessionId: row.id });
          // a task's pomodoro count goes up only for a whole one
          if (s.pomodoro && s.taskId) await incrementTaskDone(s.taskId);
          await goalReached(s);
        } catch (e) {
          console.error("[nook] failed to record session", e);
        }
      })();
    });
  }, []);
}

/** "2 分 10 秒" / "45 秒" */
export const fmtAway = (ms: number) => {
  const sec = Math.round(ms / 1000);
  return sec >= 60 ? tr("stats")("away.minSec", { m: Math.floor(sec / 60), s: sec % 60 }) : tr("stats")("away.sec", { s: sec });
};

/** The stretch just kept takes today past the daily goal: say so, once (it can only cross once a day). */
async function goalReached(s: { startedAt: number; endedAt: number; durationMs: number }) {
  const goal = useRoomPrefs.getState().dailyGoalMin;
  const today = studyDay(Date.now());
  const rows = (
    await getDb()
      .sessions.where("startedAt")
      .aboveOrEqual(Date.now() - 2 * 86_400_000)
      .toArray()
  ).filter((x) => x.deletedAt == null);
  const after = todayStats(rows, today).minutes;
  const added = minutesPerDay({ phase: "focus", ...s, subjectId: null })
    .filter(([d]) => d === today)
    .reduce((n, [, m]) => n + m, 0);
  if (after >= goal && after - added < goal) toast.success(tr("stats")("goal.reached", { goal }));
}
