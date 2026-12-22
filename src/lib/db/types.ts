/**
 * Domain entities shared by the local store (Dexie, src/lib/db/local.ts),
 * the server schema (Drizzle, src/lib/db/schema.ts) and the sync protocol.
 *
 * Conventions:
 * - ids are client-generated `crypto.randomUUID()` so offline creation works.
 * - every row has `updatedAt` (epoch ms) and `deletedAt` (soft delete) for
 *   last-write-wins sync.
 * - `userId` is null while the user is signed out (local only).
 */

interface SyncMeta {
  id: string;
  userId: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface Subject extends SyncMeta {
  name: string;
  /** css color, e.g. "#ff9f6b" */
  color: string;
  archived: boolean;
  /** minutes a week the student means to give it (0 or missing: no goal) */
  weeklyGoalMin?: number;
}

export interface Task extends SyncMeta {
  title: string;
  subjectId: string | null;
  /** estimated pomodoros */
  estimate: number;
  /** completed pomodoros linked to this task */
  done: number;
  completedAt: number | null;
  /** local day key "YYYY-MM-DD" the task is planned for (null = backlog) */
  day: string | null;
  /** fractional index for drag ordering */
  order: number;
  notes: string;
  /** a time block on its day: "HH:MM" it is planned to start (the study day: before the day's turn is after midnight);
   *  as long as its estimate. Null / missing: not on the timeline */
  planAt?: string | null;
}

export interface Exam extends SyncMeta {
  name: string;
  subjectId: string | null;
  /** epoch ms */
  at: number;
}

export interface FocusSession extends SyncMeta {
  phase: "focus" | "short" | "long";
  startedAt: number;
  endedAt: number;
  durationMs: number;
  /** a timed focus that ran to its end; false for one stopped midway or a stopwatch (counted in minutes, not pomodoros).
   *  Rows from before this field are whole pomodoros: read a missing value as true. */
  pomodoro?: boolean;
  /** added or retimed by hand (統計 → a day's records), not measured by the timer; group rankings can leave it out */
  manual?: boolean;
  /** times the page was left (hidden) during the focus, and for how long in all (ms) */
  leaves?: number;
  awayMs?: number;
  /** how it went, by the student's own account: 1 distracted, 2 so-so, 3 focused */
  rating?: 1 | 2 | 3 | null;
  taskId: string | null;
  subjectId: string | null;
  roomId: string | null;
  /** one-line "what I finished" written after the session */
  note: string;
}

export interface MixPreset extends SyncMeta {
  name: string;
  /** Partial<Record<SoundId, number>> serialised */
  mix: Record<string, number>;
  sceneId: string | null;
}

export type SyncTable = "subjects" | "tasks" | "exams" | "sessions" | "presets";

export interface SyncRecordMap {
  subjects: Subject;
  tasks: Task;
  exams: Exam;
  sessions: FocusSession;
  presets: MixPreset;
}

/** POST /api/sync body + response */
export interface SyncPush {
  since: number; // last server cursor the client saw
  changes: { [K in SyncTable]?: SyncRecordMap[K][] };
}
export interface SyncPull {
  cursor: number; // new server cursor
  changes: { [K in SyncTable]?: SyncRecordMap[K][] };
}

/** The calendar day of a moment ("YYYY-MM-DD", local): exams, calendar events, dates shown as dates. */
export const dayKey = (t: number | Date = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Calendar days from now until a moment, as people count them: 0 is today, 1 tomorrow, whatever the hours. (Rounding
 *  hours up said 8 days at 08:00 for an exam at 09:00 seven days on.) */
export const daysUntil = (at: number, now: number = Date.now()) => Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);

/*
 * The study day: when "today" turns over for studying (Settings → 統計, 一天從幾點開始). With 4, studying until
 * 01:30 still counts on the evening it began, and tasks, habits, the goal and the streak stay on that day until
 * 04:00. Focus time, the daily goal, streaks, tasks' "today" and habit check-ins use it; calendar dates do not.
 */
let dayStartHour = 0;
/** Set from the room preferences (the room keeps it in sync); 0–8. */
export const setStudyDayStart = (hour: number) => {
  dayStartHour = Math.max(0, Math.min(8, Math.round(hour)));
};
export const studyDayStartHour = () => dayStartHour;
/** The study day a moment belongs to. */
export const studyDay = (t: number | Date = Date.now()) => dayKey(new Date(t).getTime() - dayStartHour * 3_600_000);
/** When a study day begins (epoch ms). */
export const studyDayStart = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, dayStartHour).getTime();
};

/** Rest days a week that don't break a streak (統計 → 每週休息日), set from the room's prefs like the day's turn. */
let restDays = 0;
export const setRestDaysPerWeek = (n: number) => {
  restDays = Math.max(0, Math.min(3, Math.round(n)));
};
export const restDaysPerWeek = () => restDays;
