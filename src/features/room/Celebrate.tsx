"use client";

import { useEffect, useState } from "react";
import { Check, Frown, Meh, Smile, X } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { Button, IconButton, Input, toast } from "@yuhuanowo/yunui";
import { getDb, setTaskCompleted, updateSession } from "@/lib/db/local";
import { bridgeEvents } from "@/engines/bridge/store";
import { timerEvents } from "@/features/timer/store";
import { useRoomPrefs, useRoomUi } from "./store";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";

const COLORS = ["#e9a35c", "#ffd29a", "#ffffff", "#8fb3e8"];

/**
 * Completion moment (Flocus): no modal. A pill springs in above the dock and
 * confetti bursts from under the clock; the next phase has already started.
 */
export function Celebrate() {
  const c = useRoomUi((s) => s.celebrate);
  const [phase, setPhase] = useState<"in" | "out" | null>(null);

  // timer → chime + celebrate (focus) or a quiet notice (break end)
  useEffect(
    () =>
      timerEvents.onComplete((s, next) => {
        bridgeEvents.emit({ type: "chime", kind: s.phase === "focus" ? "focus-end" : "break-end" });
        if (s.phase === "focus") useRoomUi.getState().fireCelebrate(Math.max(1, Math.round(s.durationMs / 60_000)), next === "long", s.taskId);
        const t = tr("room");
        notify(s.phase === "focus" ? t("celebrate.focusDone") : t("celebrate.breakDone"), t("celebrate.next", { phase: t(`phase.${next}`) }));
      }),
    [],
  );

  const [note, setNote] = useState("");
  // how it went, by your own account (1 distracted, 2 so-so, 3 focused): kept on the record at once
  const [rating, setRating] = useState<1 | 2 | 3 | null>(null);
  const t = useTranslations("room");
  const [holding, setHolding] = useState(false);
  const sessionId = useRoomUi((s) => s.lastFocusSessionId);

  // a new completion resets the pill (during render, not in an effect)
  const [shownFor, setShownFor] = useState(c);
  if (c !== shownFor) {
    setShownFor(c);
    if (c) {
      setPhase("in");
      setNote("");
      setRating(null);
      setHolding(false);
    }
  }
  useEffect(() => {
    if (!c) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && useRoomPrefs.getState().confetti) void burst(c.long);
  }, [c]);

  // the task this session was for (if one was picked)
  const task = useLiveQuery(async () => (c?.taskId ? getDb().tasks.get(c.taskId) : undefined), [c?.taskId]);

  // the pill leaves on its own after a while — not while you point at it or write in it
  useEffect(() => {
    if (!c || phase !== "in" || holding) return;
    const out = window.setTimeout(() => setPhase("out"), 15_000);
    return () => window.clearTimeout(out);
  }, [c, phase, holding]);
  useEffect(() => {
    if (phase !== "out") return;
    const gone = window.setTimeout(() => setPhase(null), 320);
    return () => window.clearTimeout(gone);
  }, [phase]);

  const save = async (andClose = true) => {
    const v = note.trim();
    if (v && sessionId) {
      await updateSession(sessionId, { note: v.slice(0, 200) });
      toast.success(t("celebrate.noted"), task ? t("celebrate.notedUnder", { task: task.title }) : t("celebrate.notedStats"));
      setNote("");
    }
    setHolding(false);
    if (andClose) setPhase("out");
  };

  if (!c || !phase) return null;
  const done = task?.completedAt != null;
  return (
    <div
      role="status"
      onMouseEnter={() => setHolding(true)}
      onMouseLeave={() => !note.trim() && setHolding(false)}
      className={`nook-pill flex max-w-[calc(100vw-24px)] items-center gap-2.5 rounded-full border border-border bg-background/80 py-1.5 pr-1.5 pl-1.5 text-sm shadow-md backdrop-blur-xl ${phase === "in" ? "is-in" : "is-out"}`}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success-soft text-success">
        <Check className="size-4" strokeWidth={2.5} />
      </span>
      <span className="min-w-0 shrink">
        <span className="whitespace-nowrap">
          {t("celebrate.focus")}
          <span className="font-semibold tabular-nums">{t("celebrate.minutes", { n: c.minutes })}</span>
        </span>
        {task && (
          <span className="block max-w-56 truncate text-xs text-muted-foreground">
            {task.title}（{Math.min(task.done, task.estimate)}/{task.estimate}）
          </span>
        )}
      </span>
      {sessionId && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onFocus={() => setHolding(true)}
            // what you typed is kept even if you click away
            onBlur={() => (note.trim() ? void save(false) : setHolding(false))}
            placeholder={task ? t("celebrate.whereUpTo") : t("celebrate.whatDone")}
            aria-label={t("celebrate.whatDoneLabel")}
            className="h-8 w-44 rounded-full text-sm max-sm:w-28"
            maxLength={200}
          />
        </form>
      )}
      {sessionId && (
        <span role="group" aria-label={t("celebrate.rate")} className="flex shrink-0 items-center">
          {([3, 2, 1] as const).map((r) => {
            const Icon = r === 3 ? Smile : r === 2 ? Meh : Frown;
            return (
              <IconButton
                key={r}
                label={t(`celebrate.rating.${r}`)}
                icon={<Icon />}
                pressed={rating === r}
                className="size-8"
                onClick={() => {
                  const next = rating === r ? null : r;
                  setRating(next);
                  setHolding(true);
                  void updateSession(sessionId, { rating: next });
                }}
              />
            );
          })}
        </span>
      )}
      {task && !done && (
        <Button
          size="sm"
          variant="secondary"
          className="h-8 shrink-0 rounded-full"
          onClick={async () => {
            await setTaskCompleted(task.id, true);
            toast.success(t("celebrate.checked"), task.title);
          }}
        >
          {t("celebrate.taskDone")}
        </Button>
      )}
      <IconButton label={t("celebrate.close")} icon={<X />} className="size-8 shrink-0" onClick={() => void save()} />
    </div>
  );
}

async function burst(long: boolean) {
  const { default: confetti } = await import("canvas-confetti");
  const clock = document.querySelector(".nook-clock")?.getBoundingClientRect();
  const x = clock ? (clock.left + clock.width / 2) / innerWidth : 0.5;
  const y = clock ? Math.min(0.9, clock.bottom / innerHeight) : 0.55;
  confetti({ particleCount: 130, spread: 80, startVelocity: 38, ticks: 150, origin: { x, y }, colors: COLORS, zIndex: 60, disableForReducedMotion: true });
  window.setTimeout(() => {
    const pill = document.querySelector(".nook-pill")?.getBoundingClientRect();
    if (pill)
      confetti({
        particleCount: 40,
        spread: 60,
        startVelocity: 25,
        origin: { x: (pill.left + pill.width / 2) / innerWidth, y: pill.top / innerHeight },
        colors: COLORS,
        zIndex: 60,
        disableForReducedMotion: true,
      });
  }, 300);
  if (long)
    window.setTimeout(
      () => confetti({ particleCount: 90, spread: 110, startVelocity: 45, origin: { x, y }, colors: ["#ffd36b", "#ffb347", "#fff1c1"], zIndex: 60, disableForReducedMotion: true }),
      900,
    );
}

function notify(title: string, body: string) {
  if (document.visibilityState === "visible") return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, tag: "nook-timer" });
  } catch {
    /* some mobile browsers need a service worker */
  }
}
