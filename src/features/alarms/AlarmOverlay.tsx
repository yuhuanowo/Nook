"use client";

import { AlarmClock, BellOff, TimerReset } from "lucide-react";
import { Button } from "@yuhuanowo/yunui";
import { hhmm } from "@/features/room/copy";
import { useRoomPrefs } from "@/features/room/store";
import { useAlarms } from "./store";
import { useTranslations } from "next-intl";

/**
 * When an alarm or the countdown goes off, the room fills with slow moving
 * colour (the accent and the scene's light) and one question: stop, or five
 * more minutes. Alarms missed while the page was closed say so, quietly.
 */
export function AlarmOverlay() {
  const tt = useTranslations("alarms");
  const all = useAlarms((s) => s.ringing);
  const ringing = all.filter((r) => r.kind !== "reminder");
  const hour12 = useRoomPrefs((s) => s.hour12);
  const r = ringing[ringing.length - 1];
  if (!r) return null;
  const s = useAlarms.getState();
  const time = hhmm(r.at, hour12);
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="nook-alarm-title" className="nook-alarm pointer-events-auto fixed inset-0 z-[70] grid place-items-center text-white">
      <div className="nook-alarm-sky absolute inset-0" aria-hidden />
      <div className="relative flex flex-col items-center px-6 text-center">
        <AlarmClock className={r.missed ? "size-7 opacity-70" : "nook-alarm-bell size-9"} aria-hidden />
        <p className="mt-5 text-[clamp(4.5rem,16vw,9rem)] leading-none font-semibold tabular-nums">{time}</p>
        <h2 id="nook-alarm-title" className="mt-4 text-xl font-medium">
          {r.label}
        </h2>
        {r.missed && <p className="mt-2 text-sm text-white/75">{tt("overlay.missed")}</p>}
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          {r.kind === "alarm" && !r.missed && (
            <Button size="lg" variant="secondary" onClick={() => s.snooze(r.id, 5)}>
              <TimerReset className="size-4" />
              {tt("overlay.snooze")}
            </Button>
          )}
          <Button
            size="lg"
            variant="primary"
            autoFocus
            // the one thing to press: solid, like the start button
            className="bg-white text-black hover:bg-white/90 hover:text-black"
            onClick={() => {
              s.dismiss(r.id);
              if (r.kind === "countdown") s.clearCountdown();
            }}
          >
            <BellOff className="size-4" />
            {r.missed ? tt("overlay.gotIt") : tt("overlay.dismiss")}
          </Button>
        </div>
        {ringing.length > 1 && <p className="mt-6 text-xs text-white/60">{tt("overlay.more", { n: ringing.length - 1 })}</p>}
      </div>
    </div>
  );
}
