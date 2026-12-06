"use client";

import { AlarmClock, Pause, Pin, Play, X } from "lucide-react";
import { IconButton } from "@yuhuanowo/yunui";
import { formatMs } from "@/features/timer/store";
import { useAlarms } from "./store";
import { useCountdownLeft } from "./useCountdown";

/** Pinned lines, shown above the home clock like notes stuck to a monitor. */
export function PinnedNotes() {
  const pins = useAlarms((s) => s.pins);
  if (!pins.length) return null;
  return (
    <ul className="flex flex-col items-center gap-1.5">
      {pins.map((p) => (
        <li key={p.id} className="flex max-w-[min(90vw,36rem)] items-center gap-2 text-base text-white/85">
          <Pin className="size-3.5 shrink-0 rotate-45 opacity-70" aria-hidden />
          <span className="truncate">{p.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** The plain countdown, under the clock while it runs. */
export function CountdownLine() {
  const c = useAlarms((s) => s.countdown);
  const left = useCountdownLeft();
  if (!c || (!c.endsAt && !c.left)) return null;
  const running = c.endsAt !== null;
  const s = useAlarms.getState();
  return (
    <div className="nook-ui pointer-events-auto inline-flex items-center gap-1 rounded-full bg-black/25 py-1 pr-1 pl-3.5 text-sm backdrop-blur-md">
      <AlarmClock className="size-3.5 opacity-75" aria-hidden />
      <span className="ml-1 text-white/75">倒數</span>
      <span className="mr-1 font-medium tabular-nums">{formatMs(left)}</span>
      <IconButton label={running ? "暫停倒數" : "繼續倒數"} icon={running ? <Pause /> : <Play />} onClick={running ? s.pauseCountdown : s.resumeCountdown} className="size-7 text-white [&_svg]:size-3.5" />
      <IconButton label="取消倒數" icon={<X />} onClick={s.clearCountdown} className="size-7 text-white [&_svg]:size-3.5" />
    </div>
  );
}
