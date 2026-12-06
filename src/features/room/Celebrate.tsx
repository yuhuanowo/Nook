"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Input } from "@yuhuanowo/yunui";
import { updateSession } from "@/lib/db/local";
import { bridgeEvents } from "@/engines/bridge/store";
import { timerEvents } from "@/features/timer/store";
import { PHASE_LABEL } from "./copy";
import { useRoomPrefs, useRoomUi } from "./store";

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
        if (s.phase === "focus") useRoomUi.getState().fireCelebrate(Math.max(1, Math.round(s.durationMs / 60_000)), next === "long");
        notify(s.phase === "focus" ? "專注結束，休息一下吧" : "休息結束，回來專注吧", `接下來：${PHASE_LABEL[next]}`);
      }),
    [],
  );

  const [note, setNote] = useState("");
  const [holding, setHolding] = useState(false);
  const sessionId = useRoomUi((s) => s.lastFocusSessionId);

  // a new completion resets the pill (during render, not in an effect)
  const [shownFor, setShownFor] = useState(c);
  if (c !== shownFor) {
    setShownFor(c);
    if (c) {
      setPhase("in");
      setNote("");
      setHolding(false);
    }
  }
  useEffect(() => {
    if (!c) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && useRoomPrefs.getState().confetti) void burst(c.long);
  }, [c]);

  // the pill leaves on its own unless you're writing the note
  useEffect(() => {
    if (!c || phase !== "in" || holding) return;
    const out = window.setTimeout(() => setPhase("out"), 7000);
    return () => window.clearTimeout(out);
  }, [c, phase, holding]);
  useEffect(() => {
    if (phase !== "out") return;
    const gone = window.setTimeout(() => setPhase(null), 320);
    return () => window.clearTimeout(gone);
  }, [phase]);

  const save = async () => {
    const v = note.trim();
    if (v && sessionId) await updateSession(sessionId, { note: v.slice(0, 200) });
    setHolding(false);
    setPhase("out");
  };

  if (!c || !phase) return null;
  return (
    <div
      role="status"
      className={`nook-pill flex items-center gap-2.5 rounded-full border border-border bg-background/80 py-1.5 pr-1.5 pl-1.5 text-sm shadow-md backdrop-blur-xl ${phase === "in" ? "is-in" : "is-out"}`}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success-soft text-success">
        <Check className="size-4" strokeWidth={2.5} />
      </span>
      <span className="shrink-0">
        專注 <span className="font-semibold tabular-nums">+{c.minutes} 分鐘</span>
        {c.long && <span className="ml-1.5 text-muted-foreground max-sm:hidden">，接下來長休息</span>}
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
            onBlur={() => !note.trim() && setHolding(false)}
            placeholder="完成了什麼？"
            aria-label="這段完成了什麼"
            className="h-8 w-44 rounded-full text-sm max-sm:w-32"
          />
        </form>
      )}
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
      confetti({ particleCount: 40, spread: 60, startVelocity: 25, origin: { x: (pill.left + pill.width / 2) / innerWidth, y: pill.top / innerHeight }, colors: COLORS, zIndex: 60, disableForReducedMotion: true });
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
