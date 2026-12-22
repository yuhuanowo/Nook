"use client";

import { useEffect } from "react";
import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";
import { useRoomPrefs } from "@/features/room/store";
import { setAwayDue, useTimer } from "./store";
import { leavingExcused } from "@/features/focus/lock";

/**
 * Leaving the page during a focus (another tab, another app, the phone locked): each time counts, with how long, on
 * the focus (YPT's 離開次數); its record says so and the end of the focus sums it up. With 設定 → 計時器 → 離開多久就暫停
 * set, a focus left that long pauses itself (as of that moment, even when a phone slept through it), and says so on return.
 *
 * The timer is one for all tabs, so going from one Nook tab to another is not leaving: a tab in view says it is here,
 * and one that has just gone out of view stops counting.
 */
/** gone this short a time when another tab says it is in view: it was a change of tab */
const TAB_CHANGE_MS = 1500;

export function useAwayGuard() {
  useEffect(() => {
    let hiddenAt: number | null = null;
    let pauseTimer: ReturnType<typeof setTimeout> | null = null;
    let pausedForAway = false;
    const focusing = () => {
      const t = useTimer.getState();
      return t.phase === "focus" && t.status === "running";
    };
    const tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("nook-tabs");
    const visible = () => document.visibilityState === "visible";
    const onChange = () => {
      tabs?.postMessage(visible() ? "here" : "anyone?");
      if (!visible()) {
        if (!focusing() || leavingExcused()) return; // not when the room itself opened 捷徑
        hiddenAt = Date.now();
        const after = useRoomPrefs.getState().awayPauseSec;
        if (after > 0) {
          const due = hiddenAt + after * 1000;
          setAwayDue(due); // the ticker may wake before this handler does
          pauseTimer = setTimeout(() => {
            if (!focusing()) return;
            // as of when it was due: a throttled or suspended page may run this much later
            useTimer.getState().pause(due);
            pausedForAway = true;
          }, after * 1000);
        }
        return;
      }
      back();
      if (pausedForAway) {
        pausedForAway = false;
        toast.info(tr("stats")("away.paused"), tr("stats")("away.pausedBody"));
      }
    };
    const back = () => {
      if (pauseTimer) clearTimeout(pauseTimer);
      pauseTimer = null;
      setAwayDue(null);
      if (hiddenAt != null) {
        const away = Date.now() - hiddenAt;
        useTimer.getState().noteAway(away);
        // a phone suspends a page in the background, so the timeout above never ran: pause it now, as of the
        // moment it should have, so the time away isn't counted as focus (or the ticker already did, on waking)
        const after = useRoomPrefs.getState().awayPauseSec;
        const due = hiddenAt + after * 1000;
        if (after > 0 && away >= after * 1000) {
          const t = useTimer.getState();
          if (focusing()) {
            t.pause(due);
            pausedForAway = true;
          } else if (t.status === "paused" && t.pausedAt === due) pausedForAway = true;
        }
        hiddenAt = null;
      }
    };
    if (tabs)
      tabs.onmessage = (e: MessageEvent<string>) => {
        if (e.data === "anyone?") {
          if (visible()) tabs.postMessage("here");
          return;
        }
        if (hiddenAt == null) return;
        // a change of tab doesn't count; coming back to another tab after being away does
        if (Date.now() - hiddenAt < TAB_CHANGE_MS) hiddenAt = null;
        back();
      };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      tabs?.close();
      if (pauseTimer) clearTimeout(pauseTimer);
      setAwayDue(null);
    };
  }, []);
}
