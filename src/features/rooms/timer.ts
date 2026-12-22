"use client";

import { useTimer, type Phase } from "@/features/timer/store";

/**
 * Timer controls for the whole UI. In a study room too, everyone runs their own timer (YPT): the room only shows
 * each person's state on their card.
 */
export const timer = {
  start() {
    askNotify();
    useTimer.getState().start();
  },
  pause() {
    useTimer.getState().pause();
  },
  toggle() {
    if (useTimer.getState().status === "running") timer.pause();
    else timer.start();
  },
  reset() {
    useTimer.getState().reset();
  },
  skip() {
    useTimer.getState().skip();
  },
  setPhase(phase: Phase) {
    useTimer.getState().setPhase(phase);
  },
};

/** Ask once, on the first start (a user gesture), so "time's up" can reach another tab. */
function askNotify() {
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  void Notification.requestPermission().catch(() => {});
}
