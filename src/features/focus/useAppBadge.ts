"use client";

import { useEffect } from "react";
import { readingMs, useTimer } from "@/features/timer/store";

type Badging = { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

/** What the badge on the app's icon says: the minutes left in a running focus (rounded up), nothing otherwise. */
export function badgeFor(s: { phase: string; status: string; mode: string }, msLeft: number): number | null {
  if (s.phase !== "focus" || s.status !== "running" || s.mode === "stopwatch") return null;
  return Math.max(1, Math.ceil(msLeft / 60_000));
}

/**
 * The installed app's icon (iPhone / iPad Home Screen, a Mac's Dock, an installed app elsewhere) counts down the
 * focus in minutes — a small live view of it outside the page. A browser tab has no icon to badge: the calls are
 * ignored there.
 */
export function useAppBadge() {
  useEffect(() => {
    const nav = navigator as Navigator & Badging;
    if (typeof nav.setAppBadge !== "function") return;
    let last: number | null | undefined;
    const update = () => {
      const s = useTimer.getState();
      const n = badgeFor(s, readingMs(s));
      if (n === last) return;
      last = n;
      void (n == null ? nav.clearAppBadge?.() : nav.setAppBadge?.(n))?.catch(() => {});
    };
    update();
    const off = useTimer.subscribe(update);
    const id = window.setInterval(update, 15_000);
    return () => {
      off();
      window.clearInterval(id);
      void nav.clearAppBadge?.().catch(() => {});
    };
  }, []);
}
