"use client";

import { useEffect } from "react";
import { toast } from "@yuhuanowo/yunui";
import { bridgeEvents } from "@/engines/bridge/store";
import { clockNow } from "@/lib/clock";
import { occurrences } from "./due";
import { currentLocale, tr } from "@/i18n/translator";
import { useAlarms } from "./store";

/** anything older than this when the page comes back is dropped, not rung */
const MISSED_WINDOW = 12 * 3_600_000;

function notify(title: string, body: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, tag: `nook-alarm-${title}` });
  } catch {
    /* mobile browsers want a service worker for this */
  }
}

/**
 * Once a second: ring alarms, show reminders, finish the countdown. It looks
 * at everything between the last check and now, so an alarm that came due
 * while the tab slept or was closed still shows (marked as missed).
 */
export function useAlarmTicker() {
  useEffect(() => {
    let chimeAt = 0;
    const tick = () => {
      const s = useAlarms.getState();
      const now = clockNow();
      const from = Math.max(s.checkedAt, now - MISSED_WINDOW);
      const spent: string[] = [];
      for (const a of s.alarms) {
        const hits = occurrences(a, from, now);
        if (!hits.length) continue;
        const at = hits[hits.length - 1];
        const missed = now - at > 90_000;
        if (a.kind === "alarm") {
          const tt = tr("alarms");
          s.ring({ id: a.id, label: a.label || tt("alarmName"), kind: "alarm", at, missed });
          notify(a.label || tt("alarmName"), missed ? tt("missedNote") : tt("timeUp"));
        } else {
          const tt = tr("alarms");
          const text = a.label || tt("reminderName");
          const was = new Date(at).toLocaleTimeString(currentLocale(), { hour: "2-digit", minute: "2-digit", hour12: false });
          toast.info(missed ? tt("missedReminder", { text }) : text, missed ? tt("wasAt", { time: was }) : undefined);
          notify(tt("reminderName"), text);
          if (!missed) bridgeEvents.emit({ type: "chime", kind: "break-end" });
        }
        if (a.days.length === 0) spent.push(a.id);
      }
      const c = s.countdown;
      if (c?.endsAt && c.endsAt <= now) {
        useAlarms.setState({ countdown: { ...c, endsAt: null, left: 0 } });
        s.ring({ id: "countdown", label: tr("alarms")("countdownDone"), kind: "countdown", at: c.endsAt, missed: now - c.endsAt > 90_000 });
        notify(tr("alarms")("countdownDone"), tr("alarms")("timeUp"));
      }
      // one-offs switch themselves off once they've gone off; snoozes are removed
      if (spent.length)
        useAlarms.setState((st) => ({
          alarms: st.alarms.filter((a) => !(spent.includes(a.id) && a.id.startsWith("snooze-"))).map((a) => (spent.includes(a.id) ? { ...a, on: false } : a)),
        }));
      useAlarms.setState({ checkedAt: now });

      // an alarm keeps chiming (every 5 s, for at most two minutes) until it's stopped
      const live = useAlarms.getState().ringing.filter((r) => !r.missed && r.kind !== "reminder" && now - r.at < 120_000);
      if (live.length && now - chimeAt > 5_000) {
        chimeAt = now;
        bridgeEvents.emit({ type: "chime", kind: "alarm" });
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    const vis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
}
