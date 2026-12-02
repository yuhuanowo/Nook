"use client";

import { useTimer } from "../store";

/** Start; asks for notification permission the first time. */
export function startTimer() {
  const s = useTimer.getState();
  if (s.roomId) return;
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    void Notification.requestPermission().catch(() => {});
  }
  s.start();
}

export function toggleTimer() {
  const s = useTimer.getState();
  if (s.status === "running") s.pause();
  else startTimer();
}

export const PHASE_LABEL = { focus: "專注", short: "短休", long: "長休" } as const;
export const PHASE_COLOR = { focus: "#ff8f73", short: "#8fd3b0", long: "#8fd3b0" } as const;
