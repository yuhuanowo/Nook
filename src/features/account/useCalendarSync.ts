"use client";

import { useEffect } from "react";
import { useSyncStatus } from "@/lib/db/sync-client";
import { runCalendarSync } from "@/lib/calendar/client";

const EVERY = 5 * 60_000;
const MIN_GAP = 45_000;

/**
 * Keep connected calendars in step while the room is open: shortly after this
 * device's changes reach the server, when you come back to the tab, and every
 * few minutes (for edits made in the calendar app). Cheap when nothing is linked.
 */
export function useCalendarSync(userId: string | null | undefined) {
  useEffect(() => {
    if (!userId) return;
    let last = 0;
    let timer = 0;
    const go = () => {
      if (document.visibilityState !== "visible") return;
      const wait = MIN_GAP - (Date.now() - last);
      // ran a moment ago: come back when the gap is over, so a fresh edit isn't left for the next round
      if (wait > 0) {
        window.clearTimeout(timer);
        timer = window.setTimeout(go, wait);
        return;
      }
      last = Date.now();
      void runCalendarSync(userId).catch(() => {});
    };
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(go, 4000);
    };
    // a local sync finished → our edits are on the server → push them to the calendars
    const off = useSyncStatus.subscribe((s, prev) => s.at && s.at !== prev.at && soon());
    const id = window.setInterval(go, EVERY);
    const vis = () => document.visibilityState === "visible" && soon();
    document.addEventListener("visibilitychange", vis);
    soon();
    return () => {
      off();
      window.clearInterval(id);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [userId]);
}
