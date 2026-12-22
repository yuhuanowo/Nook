import { dayKey, restDaysPerWeek, studyDay, studyDayStart, type FocusSession } from "../../lib/db/types";

type Sess = Pick<FocusSession, "phase" | "startedAt" | "endedAt" | "durationMs" | "subjectId" | "pomodoro">;

const MIN = 60_000;

/** Local-midnight Date for a "YYYY-MM-DD" key. */
export function parseDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}
/** Add whole calendar days (DST-safe: works on local y/m/d). */
export function addDays(key: string, n: number): string {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/**
 * A session's focused minutes on each study day it touched. One that runs past the day's turn (midnight, or the
 * hour set in 統計) counts on both days (YPT), in proportion: the focused time is spread evenly over its span,
 * since pauses aren't timestamped.
 */
export function minutesPerDay(s: Sess): [string, number][] {
  const total = s.durationMs / MIN;
  const end = s.endedAt;
  const start = Math.min(s.startedAt, end - s.durationMs);
  if (studyDay(start) === studyDay(end) || end <= start) return [[studyDay(end), total]];
  const out: [string, number][] = [];
  for (let t = start; t < end;) {
    const day = studyDay(t);
    // the next study day begins at its hour (04:00 tomorrow, say)
    const next = Math.min(end, studyDayStart(addDays(day, 1)));
    out.push([day, (total * (next - t)) / (end - start)]);
    t = next;
  }
  return out;
}

/** study day -> focus minutes: every focus counts, a whole pomodoro or not. */
export function minutesByDay(sessions: Sess[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    if (s.phase !== "focus") continue;
    for (const [k, m] of minutesPerDay(s)) map.set(k, (map.get(k) ?? 0) + m);
  }
  return map;
}

/**
 * One study day's record (YPT's day view): its focus stretches in order, the minutes, when studying first began
 * and last ended, the longest single stretch, and the whole pomodoros. A stretch that crosses the day's turn
 * belongs to the days it touched, with its part on each.
 */
export function daySummary<S extends Sess & { id?: string }>(sessions: S[], day: string) {
  const parts = sessions
    .filter((s) => s.phase === "focus")
    .map((s) => ({ s, minutes: minutesPerDay(s).find(([d]) => d === day)?.[1] ?? 0 }))
    .filter((x) => x.minutes > 0)
    .sort((a, b) => a.s.startedAt - b.s.startedAt);
  return {
    stretches: parts,
    minutes: parts.reduce((n, x) => n + x.minutes, 0),
    first: parts.length ? Math.min(...parts.map((x) => x.s.startedAt)) : null,
    last: parts.length ? Math.max(...parts.map((x) => x.s.endedAt)) : null,
    // the part on this day, as the list shows it (a stretch begun yesterday is longer than what today holds)
    longest: parts.reduce((n, x) => Math.max(n, x.minutes), 0),
    pomodoros: parts.filter((x) => isPomodoro(x.s) && studyDay(x.s.endedAt) === day).length,
    breaks: breaksBetween(parts.map((x) => x.s)),
  };
}

/**
 * The rests between one focus and the next on a day: the gap from one's end to the next one's start (a minute or
 * more; overlapping or back-to-back ones have none). The gap after the day's last focus isn't a break.
 */
export function breaksBetween(focus: Pick<FocusSession, "startedAt" | "endedAt" | "durationMs">[]) {
  const sorted = [...focus].sort((a, b) => a.startedAt - b.startedAt);
  const out: { from: number; to: number; minutes: number }[] = [];
  let end = -Infinity;
  for (const s of sorted) {
    const start = Math.min(s.startedAt, s.endedAt - s.durationMs);
    if (end > -Infinity && start - end >= MIN) out.push({ from: end, to: start, minutes: (start - end) / MIN });
    end = Math.max(end, s.endedAt);
  }
  return out;
}

/* ---------------- periods: a week or a month, and how it went ---------------- */

export type PeriodKind = "week" | "month";

/**
 * The week (Monday to Sunday) or the calendar month holding `today`, moved `offset` periods back (negative) or
 * forward; its days in order. Study days, so a week is seven of them however the day's turn is set.
 */
export function period(kind: PeriodKind, today: string, offset = 0): { from: string; to: string; days: string[] } {
  if (kind === "week") {
    const dow = (parseDay(today).getDay() + 6) % 7; // Monday = 0
    const from = addDays(today, -dow + offset * 7);
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    return { from, to: days[6], days };
  }
  const t = parseDay(today);
  const first = new Date(t.getFullYear(), t.getMonth() + offset, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const days = Array.from({ length: last.getDate() }, (_, i) => dayKey(new Date(first.getFullYear(), first.getMonth(), i + 1)));
  return { from: days[0], to: days[days.length - 1], days };
}

/** A period's totals: minutes, days studied, the average over the days that have come, and the period before's minutes. */
export function periodSummary(byDay: Map<string, number>, kind: PeriodKind, today: string, offset = 0) {
  const p = period(kind, today, offset);
  const prev = period(kind, today, offset - 1);
  const sum = (days: string[]) => days.reduce((n, d) => n + (byDay.get(d) ?? 0), 0);
  const elapsed = p.days.filter((d) => d <= today);
  const minutes = sum(p.days);
  return {
    ...p,
    minutes,
    activeDays: elapsed.filter((d) => (byDay.get(d) ?? 0) > 0).length,
    elapsed: elapsed.length,
    average: elapsed.length ? minutes / elapsed.length : 0,
    previous: sum(prev.days),
  };
}

/** Minutes per subject on the study days from..to (a focus across the day's turn is split, as for the days). */
export function subjectsIn(sessions: Sess[], from: string, to: string) {
  const map = new Map<string | null, number>();
  for (const s of sessions) {
    if (s.phase !== "focus") continue;
    for (const [day, m] of minutesPerDay(s)) if (day >= from && day <= to) map.set(s.subjectId, (map.get(s.subjectId) ?? 0) + m);
  }
  return [...map.entries()].map(([subjectId, minutes]) => ({ subjectId, minutes })).sort((a, b) => b.minutes - a.minutes);
}

/**
 * Focus minutes in each hour of the clock (0..23, local) for sessions on the study days from..to (all when not
 * given); a session is spread over the hours it spans.
 */
export function hourBuckets(sessions: Sess[], from?: string, to?: string): number[] {
  const buckets = new Array<number>(24).fill(0);
  for (const s of sessions) {
    if (s.phase !== "focus" || s.durationMs <= 0) continue;
    const day = studyDay(s.endedAt);
    if ((from && day < from) || (to && day > to)) continue;
    const end = s.endedAt;
    let t = end - s.durationMs;
    while (t < end) {
      const d = new Date(t);
      const next = Math.min(end, new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime());
      buckets[d.getHours()] += (next - t) / MIN;
      t = next;
    }
  }
  return buckets;
}

/** A whole pomodoro (rows from before the field are). */
export const isPomodoro = (s: Pick<FocusSession, "phase" | "pomodoro">) => s.phase === "focus" && s.pomodoro !== false;

/** Consecutive days with focus > 0 ending today (or yesterday if today is still empty). */
/**
 * Days studied in a row ending today (or yesterday if today is still empty). Up to `rest` days a week (Monday to
 * Sunday) without study keep it going (YPT's rest days); they don't count as days studied.
 */
export function streak(byDay: Map<string, number>, today: string, rest = restDaysPerWeek()): number {
  let cursor = (byDay.get(today) ?? 0) > 0 ? today : addDays(today, -1);
  let n = 0;
  const restsInWeek = new Map<string, number>();
  for (let guard = 0; guard < 3660; guard++) {
    if ((byDay.get(cursor) ?? 0) > 0) n++;
    else {
      const week = addDays(cursor, -((parseDay(cursor).getDay() + 6) % 7));
      const used = restsInWeek.get(week) ?? 0;
      // a rest day only bridges to studying before it: nothing studied yet means the streak hasn't begun
      if (used >= rest || n === 0) break;
      restsInWeek.set(week, used + 1);
    }
    cursor = addDays(cursor, -1);
  }
  // rest days at the far end don't belong to it
  return n;
}

export function lastNDays(byDay: Map<string, number>, n: number, today: string) {
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - (n - 1));
    return { day, minutes: byDay.get(day) ?? 0 };
  });
}

/** Today's focus minutes (every focus, the part of it today) and whole pomodoros (counted on the day they ended). */
export function todayStats(sessions: Sess[], today: string) {
  let minutes = 0;
  let pomodoros = 0;
  for (const s of sessions) {
    if (s.phase !== "focus") continue;
    for (const [k, m] of minutesPerDay(s)) if (k === today) minutes += m;
    if (isPomodoro(s) && studyDay(s.endedAt) === today) pomodoros++;
  }
  return { minutes, pomodoros };
}

/** Minutes per subject (null = uncategorised) for sessions ending on/after `fromDay`, descending. */
export function bySubject(sessions: Sess[], fromDay: string) {
  const map = new Map<string | null, number>();
  for (const s of sessions) {
    if (s.phase !== "focus" || studyDay(s.endedAt) < fromDay) continue;
    map.set(s.subjectId, (map.get(s.subjectId) ?? 0) + s.durationMs / MIN);
  }
  return [...map.entries()].map(([subjectId, minutes]) => ({ subjectId, minutes })).sort((a, b) => b.minutes - a.minutes);
}

interface HeatCell {
  day: string;
  minutes: number;
  /** 0..4 */
  level: number;
  future: boolean;
}
const heatLevel = (minutes: number) => (minutes <= 0 ? 0 : minutes < 25 ? 1 : minutes < 60 ? 2 : minutes < 120 ? 3 : 4);

/**
 * GitHub-style grid: `weeks` columns × 7 rows (Sun..Sat), the last column being
 * the week containing `today`. Returned column-major.
 */
export function heatmap(byDay: Map<string, number>, today: string, weeks = 53): HeatCell[][] {
  const dow = parseDay(today).getDay();
  const start = addDays(today, -dow - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = addDays(start, w * 7 + d);
      const minutes = day > today ? 0 : (byDay.get(day) ?? 0);
      return { day, minutes, level: heatLevel(minutes), future: day > today };
    }),
  );
}

/** Hour of day (0..23, local) with most focus minutes; minutes are spread across the hours a session spans. Null if no data. */
export function bestHour(sessions: Sess[]): { hour: number; minutes: number } | null {
  const buckets = hourBuckets(sessions);
  let hour = 0;
  for (let h = 1; h < 24; h++) if (buckets[h] > buckets[hour]) hour = h;
  return buckets[hour] > 0 ? { hour, minutes: buckets[hour] } : null;
}

import { tr } from "@/i18n/translator";

/** minutes as words: "45 分" / "2 小時 0 分" (in the room's language) */
export const fmtMinutes = (m: number) => {
  const r = Math.round(m);
  return r >= 60 ? tr("stats")("hourMinutes", { h: String(Math.floor(r / 60)), m: String(r % 60) }) : tr("stats")("minutes", { n: String(r) });
};
