import { dayKey, type FocusSession } from "../../lib/db/types";

type Sess = Pick<FocusSession, "phase" | "startedAt" | "endedAt" | "durationMs" | "subjectId">;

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

/** day key -> focus minutes. Only focus phases count; keyed by local end day. */
export function minutesByDay(sessions: Sess[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    if (s.phase !== "focus") continue;
    const k = dayKey(s.endedAt);
    map.set(k, (map.get(k) ?? 0) + s.durationMs / MIN);
  }
  return map;
}

/** Consecutive days with focus > 0 ending today (or yesterday if today is still empty). */
export function streak(byDay: Map<string, number>, today: string): number {
  let cursor = (byDay.get(today) ?? 0) > 0 ? today : addDays(today, -1);
  let n = 0;
  while ((byDay.get(cursor) ?? 0) > 0) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export function lastNDays(byDay: Map<string, number>, n: number, today: string) {
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - (n - 1));
    return { day, minutes: byDay.get(day) ?? 0 };
  });
}

export function todayStats(sessions: Sess[], today: string) {
  let minutes = 0;
  let pomodoros = 0;
  for (const s of sessions) {
    if (s.phase !== "focus" || dayKey(s.endedAt) !== today) continue;
    minutes += s.durationMs / MIN;
    pomodoros++;
  }
  return { minutes, pomodoros };
}

/** Minutes per subject (null = uncategorised) for sessions ending on/after `fromDay`, descending. */
export function bySubject(sessions: Sess[], fromDay: string) {
  const map = new Map<string | null, number>();
  for (const s of sessions) {
    if (s.phase !== "focus" || dayKey(s.endedAt) < fromDay) continue;
    map.set(s.subjectId, (map.get(s.subjectId) ?? 0) + s.durationMs / MIN);
  }
  return [...map.entries()].map(([subjectId, minutes]) => ({ subjectId, minutes })).sort((a, b) => b.minutes - a.minutes);
}

export interface HeatCell {
  day: string;
  minutes: number;
  /** 0..4 */
  level: number;
  future: boolean;
}
export const heatLevel = (minutes: number) => (minutes <= 0 ? 0 : minutes < 25 ? 1 : minutes < 60 ? 2 : minutes < 120 ? 3 : 4);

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
  const buckets = new Array<number>(24).fill(0);
  for (const s of sessions) {
    if (s.phase !== "focus" || s.durationMs <= 0) continue;
    const end = s.endedAt;
    let t = end - s.durationMs;
    while (t < end) {
      const d = new Date(t);
      const next = Math.min(end, new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime());
      buckets[d.getHours()] += (next - t) / MIN;
      t = next;
    }
  }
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
