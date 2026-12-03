"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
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

  useEffect(() => {
    if (!c) return;
    setPhase("in");
    const out = window.setTimeout(() => setPhase("out"), c.long ? 6000 : 2800);
    const gone = window.setTimeout(() => setPhase(null), (c.long ? 6000 : 2800) + 320);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && useRoomPrefs.getState().confetti) void burst(c.long);
    return () => {
      window.clearTimeout(out);
      window.clearTimeout(gone);
    };
  }, [c]);

  if (!c || !phase) return null;
  return (
    <div
      role="status"
      className={`nook-pill flex items-center gap-2.5 rounded-full border border-border bg-background/80 py-1.5 pr-4 pl-1.5 text-sm shadow-md backdrop-blur-xl ${phase === "in" ? "is-in" : "is-out"}`}
    >
      <span className="grid size-7 place-items-center rounded-full bg-success-soft text-success">
        <Check className="size-4" strokeWidth={2.5} />
      </span>
      <span>
        專注 <span className="font-semibold tabular-nums">+{c.minutes} 分鐘</span>
        {c.long && <span className="ml-1.5 text-muted-foreground">· 接下來長休息</span>}
      </span>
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
    new Notification(`Nook 窩・${title}`, { body, tag: "nook-timer" });
  } catch {
    /* some mobile browsers need a service worker */
  }
}
