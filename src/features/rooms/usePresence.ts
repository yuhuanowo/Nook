"use client";

import { useEffect } from "react";
import { useRoomPrefs } from "@/features/room/store";
import { focusedMs, useTimer } from "@/features/timer/store";
import { getDb } from "@/lib/db/local";

/**
 * Signed in: tell friends and fellow group members what my timer is doing (YPT's live status), on every change and
 * each minute while it runs. The subject goes only when it is shared (the same switch as in a study room).
 */
export function usePresence(userId: string | null | undefined) {
  useEffect(() => {
    if (!userId) return;
    let last = "";
    const say = async (force = false) => {
      const t = useTimer.getState();
      const now = Date.now();
      const state = t.status === "running" ? (t.phase === "focus" ? "focus" : "break") : t.status === "paused" ? "paused" : "idle";
      const subject =
        useRoomPrefs.getState().shareSubject && t.subjectId
          ? await getDb()
              .subjects.get(t.subjectId)
              .then((x) => (x && !x.deletedAt ? { name: x.name.slice(0, 30), color: x.color } : null))
              .catch(() => null)
          : null;
      const body = {
        action: "presence",
        state,
        mode: t.mode,
        at: now,
        // pauses taken out: now − since is the time this stretch has run
        since: state === "idle" ? null : now - (t.phase === "focus" ? focusedMs(t, now) : now - (t.startedAt ?? now)),
        endsAt: state === "focus" || state === "break" ? t.endsAt : null,
        subject,
      };
      // idle and unchanged: nothing to say again
      const key = `${state}|${t.mode}|${subject?.name ?? ""}`;
      if (!force && state === "idle" && key === last) return;
      last = key;
      await fetch("/api/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
    };
    void say(true);
    const off = useTimer.subscribe((s, prev) => {
      if (s.status !== prev.status || s.phase !== prev.phase || s.mode !== prev.mode || s.subjectId !== prev.subjectId) void say(true);
    });
    const offShare = useRoomPrefs.subscribe((s, prev) => s.shareSubject !== prev.shareSubject && void say(true));
    // a minute apart while it runs (the server forgets a status after three quiet minutes)
    const every = window.setInterval(() => void say(), 60_000);
    return () => {
      off();
      offShare();
      window.clearInterval(every);
    };
  }, [userId]);
}
