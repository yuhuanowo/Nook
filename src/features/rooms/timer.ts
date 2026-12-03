"use client";

import { useTimer, type Phase } from "@/features/timer/store";
import { sendRoom, useRoomLive } from "./store";

/**
 * Timer controls for the whole UI. Alone they drive the local timer; inside a
 * room they go to the server, which pushes the shared timer back to everyone.
 */
const inRoom = () => !!useRoomLive.getState().code && !!useTimer.getState().roomId;

export const timer = {
  start() {
    askNotify();
    if (inRoom()) void sendRoom({ type: "timer", op: "start" });
    else useTimer.getState().start();
  },
  pause() {
    if (inRoom()) void sendRoom({ type: "timer", op: "pause" });
    else useTimer.getState().pause();
  },
  toggle() {
    if (useTimer.getState().status === "running") timer.pause();
    else timer.start();
  },
  reset() {
    if (inRoom()) void sendRoom({ type: "timer", op: "reset" });
    else useTimer.getState().reset();
  },
  skip() {
    if (inRoom()) void sendRoom({ type: "timer", op: "skip" });
    else useTimer.getState().skip();
  },
  setPhase(phase: Phase) {
    if (inRoom()) void sendRoom({ type: "phase", phase });
    else useTimer.getState().setPhase(phase);
  },
};

/** Ask once, on the first start (a user gesture), so "time's up" can reach another tab. */
function askNotify() {
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  void Notification.requestPermission().catch(() => {});
}
