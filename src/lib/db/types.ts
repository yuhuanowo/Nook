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

export interface SyncMeta {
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

export const dayKey = (t: number | Date = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
