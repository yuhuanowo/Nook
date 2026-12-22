"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, toast } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { focusedMs, useTimer } from "./store";
import { fmtMinutes } from "@/features/stats/aggregate";

/** After asking, this long with no answer and the stopwatch stops itself at the last sign of someone there. */
export const NO_ANSWER_MS = 10 * 60_000;
const CHECK_MS = 30_000;
const hhmm = (t: number) => new Date(t).toTimeString().slice(0, 5);

/** The question, as it stood when it was asked: when, the last sign of someone there, and which run it is about. */
interface Asked {
  at: number;
  last: number;
  run: number;
}

/**
 * "Still studying?" for a stopwatch left running (YPT's guard): it has no end of its own, so one forgotten turns
 * hours away into hours studied. After `stillThereMin` with no key, click, scroll or touch it asks; the answer is
 * "still here", "stop at the last time I did something" (only the time until then counts) or "keep it all". No
 * answer for ten more minutes and it stops at the last sign of someone there, and says so when they're back.
 */
export function StillThere() {
  const t = useTranslations("settings.timer.stillThere");
  const minutes = useRoomPrefs((s) => s.stillThereMin);
  const mode = useTimer((s) => s.mode);
  const status = useTimer((s) => s.status);
  // one running stretch: a pause ends it, so a question left from before the pause is not asked again
  const run = useTimer((s) => s.runningSince);
  // the last key, click, scroll or touch (0 until the page has seen one: the run's start counts then)
  const last = useRef(0);
  const [asked, setAsked] = useState<Asked | null>(null);
  // a question is about one run of the stopwatch: stopped or restarted since, it no longer stands
  const live = mode === "stopwatch" && status === "running" && run != null;
  const open = live && asked != null && asked.run === run;
  const openRef = useRef(false);
  const stoppedFor = useRef<{ at: number; kept: number } | null>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // any sign of someone there; while the question is up a click is an answer, not a sign the time since counts
  useEffect(() => {
    const seen = () => {
      if (openRef.current) return;
      last.current = Date.now();
      // back after it stopped itself: say what happened
      const s = stoppedFor.current;
      if (s) {
        stoppedFor.current = null;
        toast.info(t("stoppedTitle", { time: hhmm(s.at) }), t("stoppedBody", { dur: fmtMinutes(s.kept / 60_000) }));
      }
    };
    const opts = { passive: true, capture: true } as const;
    for (const e of ["pointerdown", "keydown", "wheel", "touchstart"] as const) window.addEventListener(e, seen, opts);
    return () => {
      for (const e of ["pointerdown", "keydown", "wheel", "touchstart"] as const) window.removeEventListener(e, seen, opts);
    };
  }, [t]);

  useEffect(() => {
    if (!live || minutes <= 0) return;
    const check = () => {
      const s = useTimer.getState();
      const now = Date.now();
      // starting the stopwatch is a sign of someone there
      const lastSign = Math.max(last.current, s.runningSince ?? 0);
      if (!open) {
        if (now - lastSign >= minutes * 60_000) setAsked({ at: now, last: lastSign, run: run! });
        return;
      }
      if (asked && now - asked.at >= NO_ANSWER_MS) {
        const kept = Math.min(focusedMs(s, now), s.elapsedBeforePauseMs + Math.max(0, asked.last - (s.runningSince ?? asked.last)));
        s.stopAt(asked.last);
        stoppedFor.current = { at: asked.last, kept };
        setAsked(null);
      }
    };
    check();
    const id = window.setInterval(check, CHECK_MS);
    return () => window.clearInterval(id);
  }, [live, run, minutes, open, asked]);

  const answer = (how: "here" | "stop" | "keep") => {
    const s = useTimer.getState();
    if (how === "here") last.current = Date.now();
    else if (how === "stop" && asked) s.stopAt(asked.last);
    else if (how === "keep") s.reset();
    setAsked(null);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && answer("here")}>
      <DialogContent closeLabel={t("close")}>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{asked && t("body", { dur: fmtMinutes((asked.at - asked.last) / 60_000), time: hhmm(asked.last) })}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-wrap gap-2">
          <Button variant="ghost" onClick={() => answer("keep")}>
            {t("keep")}
          </Button>
          <Button variant="secondary" onClick={() => answer("stop")}>
            {asked && t("stop", { time: hhmm(asked.last) })}
          </Button>
          <Button onClick={() => answer("here")}>{t("here")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
