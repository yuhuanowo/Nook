"use client";

import { useEffect } from "react";
import { incrementTaskDone, createSession } from "@/lib/db/local";
import { timerEvents } from "@/features/timer/store";
import { useRoomUi } from "@/features/room/store";

/** Mount once (app shell). Persists every completed phase as a FocusSession. */
export function useSessionRecorder() {
  useEffect(() => {
    return timerEvents.onComplete((s) => {
      void (async () => {
        try {
          const row = await createSession({
            phase: s.phase,
            startedAt: s.startedAt,
            endedAt: s.endedAt,
            durationMs: s.durationMs,
            taskId: s.taskId ?? null,
            subjectId: s.subjectId ?? null,
            roomId: s.roomId ?? null,
            note: "",
          });
          if (s.phase === "focus") useRoomUi.setState({ lastFocusSessionId: row.id });
          if (s.phase === "focus" && s.taskId) await incrementTaskDone(s.taskId);
        } catch (e) {
          console.error("[nook] failed to record session", e);
        }
      })();
    });
  }, []);
}
