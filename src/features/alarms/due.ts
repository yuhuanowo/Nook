/**
 * Alarms and reminders are wall-clock times ("07:30", optionally on some weekdays).
 * `occurrences` lists every moment one of them goes off inside (from, to] — the
 * ticker passes the last moment it checked, so an alarm that came due while the
 * tab was closed (or the laptop asleep) is still found when the page returns.
 */

import { tr } from "@/i18n/translator";

export interface AlarmLike {
  id: string;
  /** "HH:MM", 24-hour */
  time: string;
  /** weekdays it repeats on (0 = Sunday); empty = once, on the next time it comes round */
  days: number[];
  on: boolean;
  /** for one-off alarms: epoch ms it was armed (it only fires after this) */
  armedAt: number;
}

export function parseHHMM(t: string): [number, number] | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return [h, min];
}

/** Every fire time of `a` in (from, to], oldest first. Spans at most 8 days. */
export function occurrences(a: AlarmLike, from: number, to: number): number[] {
  if (!a.on || to <= from) return [];
  const hm = parseHHMM(a.time);
  if (!hm) return [];
  const start = Math.max(from, to - 8 * 86_400_000, a.days.length === 0 ? a.armedAt : -Infinity);
  const out: number[] = [];
  const d = new Date(start);
  d.setHours(hm[0], hm[1], 0, 0);
  if (d.getTime() <= start) d.setDate(d.getDate() + 1);
  // check the day before too in case `start` sits just after midnight of a DST shift
  for (let i = 0; i < 9 && d.getTime() <= to; i++) {
    const t = d.getTime();
    if (t > start && (a.days.length === 0 || a.days.includes(d.getDay()))) {
      out.push(t);
      if (a.days.length === 0) break; // a one-off goes off once
    }
    d.setDate(d.getDate() + 1);
    d.setHours(hm[0], hm[1], 0, 0);
  }
  return out;
}

/** The next time `a` goes off after `now`, or null when it's off. */
export function nextOccurrence(a: AlarmLike, now: number): number | null {
  const r = occurrences(a, now, now + 8 * 86_400_000);
  return r[0] ?? null;
}

/** "明天 07:30", "週三 07:30", "今天 07:30" */
export function describeNext(t: number, now: number, fmt: (d: Date) => string): string {
  const day = (x: number) => {
    const d = new Date(x);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const diff = Math.round((day(t) - day(now)) / 86_400_000);
  const tt = tr("alarms");
  const WEEK = ["d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const;
  const label = diff === 0 ? tt("today") : diff === 1 ? tt("tomorrow") : tt("weekdayName", { w: tt(`week.${WEEK[new Date(t).getDay()]}`) });
  return `${label} ${fmt(new Date(t))}`;
}
