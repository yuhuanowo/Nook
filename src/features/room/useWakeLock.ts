"use client";

import { useEffect } from "react";
import { useTimer } from "@/features/timer/store";

/** Keep the screen awake while a session runs (PLAN §E). Released when paused or hidden; re-taken on return. */
export function useWakeLock() {
  const running = useTimer((s) => s.status === "running");
  useEffect(() => {
    if (!running || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const take = async () => {
      try {
        lock = await navigator.wakeLock.request("screen");
        if (!alive) void lock.release();
      } catch {
        /* battery saver or no permission: the timer still works */
      }
    };
    const onVis = () => document.visibilityState === "visible" && void take();
    void take();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, [running]);
}
