"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { bridgeEvents } from "@/engines/bridge/store";
import { formatMs, timerEvents, useRemainingMs, useTimer, useTimerTicker } from "../store";
import { PHASE_LABEL } from "./actions";

const BASE_TITLE = "Nook 窩";

/** Mount once in the shell: ticker, document.title countdown, completion notification + chime. */
export function TimerEffects() {
  useTimerTicker();
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();

  useEffect(() => {
    document.title = status === "running" ? `${formatMs(remaining)} ${PHASE_LABEL[phase]} · ${BASE_TITLE}` : BASE_TITLE;
  }, [status, phase, remaining]);
  useEffect(() => () => void (document.title = BASE_TITLE), []);

  useEffect(
    () =>
      timerEvents.onComplete((session, next) => {
        const msg = session.phase === "focus" ? "專注結束，休息一下吧" : "休息結束，準備開始專注";
        bridgeEvents.emit({ type: "chime", kind: session.phase === "focus" ? "focus-end" : "break-end" });
        toast(msg, { description: `接下來：${PHASE_LABEL[next]}` });
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification(`Nook 窩 · ${msg}`, { body: `接下來：${PHASE_LABEL[next]}`, tag: "nook-timer" });
          } catch {
            /* some mobile browsers require a service worker */
          }
        }
      }),
    [],
  );
  return null;
}
