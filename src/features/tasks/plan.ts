import { minutesPerDay } from "@/features/stats/aggregate";
import { studyDayStart, type FocusSession, type Task } from "@/lib/db/types";

/*
 * The day as a timeline (YPT's planner): what was planned (tasks with a time, as long as their estimate) beside what
 * was studied (the day's focus records). Positions are minutes from the start of the study day (its turn, 04:00 by
 * default), so a block after midnight sits after the evening.
 */

export interface Block {
  id: string;
  /** minutes from the start of the study day */
  from: number;
  to: number;
  title: string;
  subjectId: string | null;
  done?: boolean;
}

/** "HH:MM" on a study day, as minutes from its start: an hour before the day's turn is after midnight. */
export function planMinute(hhmm: string, dayStartHour: number): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return ((h - dayStartHour + 24) % 24) * 60 + min;
}

/** Minutes from the study day's start back to "HH:MM". */
export function minuteToHHMM(minute: number, dayStartHour: number): string {
  const total = (((minute + dayStartHour * 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** The planned blocks of a day's tasks (only those with a time), in order. */
export function plannedBlocks(tasks: Pick<Task, "id" | "title" | "subjectId" | "estimate" | "planAt" | "completedAt">[], dayStartHour: number, focusMin: number): Block[] {
  const out: Block[] = [];
  for (const t of tasks) {
    const from = t.planAt ? planMinute(t.planAt, dayStartHour) : null;
    if (from == null) continue;
    out.push({ id: t.id, from, to: Math.min(1440, from + Math.max(1, t.estimate) * focusMin), title: t.title, subjectId: t.subjectId, done: !!t.completedAt });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** What was studied on `day`: each focus record as a block (the part of it on this study day). */
export function actualBlocks(sessions: Pick<FocusSession, "id" | "phase" | "startedAt" | "endedAt" | "durationMs" | "subjectId" | "deletedAt" | "note">[], day: string): Block[] {
  const start = studyDayStart(day);
  const out: Block[] = [];
  for (const s of sessions) {
    if (s.phase !== "focus" || s.deletedAt != null) continue;
    if (!minutesPerDay({ ...s, pomodoro: false }).some(([d]) => d === day)) continue;
    const from = Math.max(0, (Math.min(s.startedAt, s.endedAt - s.durationMs) - start) / 60_000);
    const to = Math.min(1440, (s.endedAt - start) / 60_000);
    if (to > from) out.push({ id: s.id, from, to, title: s.note, subjectId: s.subjectId });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** The hours worth showing: from the first block (or 08:00) to the last (or 22:00), whole hours, on the study day. */
export function visibleHours(blocks: Block[], dayStartHour: number, now?: number): { from: number; to: number } {
  const ends = blocks.flatMap((b) => [b.from, b.to]).concat(now != null ? [now] : []);
  const lo = Math.min(planMinute("08:00", dayStartHour)!, ...ends);
  const hi = Math.max(planMinute("22:00", dayStartHour)!, ...ends);
  return { from: Math.max(0, Math.floor(lo / 60) * 60), to: Math.min(1440, Math.ceil(hi / 60) * 60) };
}
