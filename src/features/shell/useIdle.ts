"use client";

import { useEffect } from "react";
import { useUi } from "./store";
import { useWidgets } from "./widgets/store";

export const IDLE_MS = 15_000;

/**
 * Screensaver: after 15 s without pointer/key activity, hide all UI (the clock
 * stays, dimmed and drifting). Blocked while a dialog / dock sheet is open.
 * Writes `data-idle` on <html>, which globals.css keys off.
 */
export function useIdle() {
  useEffect(() => {
    let timer: number | undefined;
    const blocked = () => {
      const u = useUi.getState();
      return u.paletteOpen || u.helpOpen || useWidgets.getState().dockActive !== null;
    };
    const setIdle = (v: boolean) => {
      if (useUi.getState().idle !== v) useUi.getState().setIdle(v);
      document.documentElement.dataset.idle = String(v);
    };
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (blocked()) arm();
        else setIdle(true);
      }, IDLE_MS);
    };
    const onActivity = () => {
      if (useUi.getState().idle) setIdle(false);
      arm();
    };
    const events = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, onActivity, { passive: true });
    const unsub = useUi.subscribe((s, prev) => {
      if ((s.paletteOpen && !prev.paletteOpen) || (s.helpOpen && !prev.helpOpen)) onActivity();
    });
    setIdle(false);
    arm();
    return () => {
      window.clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, onActivity);
      unsub();
      delete document.documentElement.dataset.idle;
    };
  }, []);
}
