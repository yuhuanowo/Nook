"use client";

import { useEffect, useState } from "react";
import { useBridge } from "@/engines/bridge/store";
import { effectiveTime } from "@/engines/bridge/derive";
import { formatMs, useRemainingMs, useTimer } from "@/features/timer/store";
import { PHASE_COLOR, PHASE_LABEL } from "@/features/timer/ui/actions";
import { cn } from "@/lib/utils";
import { usePrefs, type ClockStyle } from "./store";

const STYLE: Record<ClockStyle, string> = {
  classic: "font-display font-medium tracking-tight",
  minimal: "font-display font-extralight tracking-wide",
  mono: "font-mono font-light tracking-tighter",
};

/** Big clock, top-centre. Shows the pomodoro countdown while a timer is active. */
export function Clock({ children }: { children?: React.ReactNode }) {
  const { clockStyle, hour12, showSeconds, showDate } = usePrefs();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const round = useTimer((s) => s.round);
  const remaining = useRemainingMs();
  // honour presentation-mode time scrubbing / locked hour
  const bridge = useBridge.getState();
  const d = new Date(effectiveTime({ syncMode: bridge.syncMode, locked: bridge.locked, timeOffsetMs: bridge.timeOffsetMs }, now));

  const timerMode = status !== "idle";
  const time = d.toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    second: showSeconds ? "2-digit" : undefined,
    hour12,
  });
  const date = d.toLocaleDateString("zh-TW", { month: "long", day: "numeric", weekday: "long" });
  const color = PHASE_COLOR[phase];

  return (
    <div className="clock-drift idle-dim pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col items-center px-4 pt-[max(1.25rem,4vh)] text-center text-white select-none">
      <div
        suppressHydrationWarning
        aria-live="off"
        className={cn(
          "leading-none tabular-nums drop-shadow-[0_2px_24px_rgb(0_0_0/0.45)]",
          STYLE[clockStyle],
          "text-[clamp(3.75rem,13vw,9.5rem)]",
        )}
        style={timerMode ? { color } : undefined}
      >
        {timerMode ? formatMs(remaining) : time}
      </div>
      <div className="mt-2 text-sm text-white/75 drop-shadow-[0_1px_8px_rgb(0_0_0/0.6)] sm:text-base" suppressHydrationWarning>
        {timerMode ? (
          <span>
            {PHASE_LABEL[phase]}
            {phase === "focus" ? ` · 第 ${round + 1} 輪` : ""}
            {status === "paused" ? " · 已暫停" : ""}
            <span className="mx-2 opacity-50">|</span>
            {time}
          </span>
        ) : (
          showDate && date
        )}
      </div>
      {children && <div className="idle-fade pointer-events-auto mt-3">{children}</div>}
    </div>
  );
}
