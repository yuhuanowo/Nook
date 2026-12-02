/** Pure sync logic shared by the server route and the browser runner. */
import { z } from "zod";
import type { SyncPush, SyncTable } from "./types";

export const MAX_ROWS_PER_TABLE = 2000;

const num = z.number().finite();
const meta = {
  id: z.string().min(1).max(100),
  userId: z.string().nullable().optional(),
  createdAt: num,
  updatedAt: num,
  deletedAt: num.nullable(),
};

export const rowSchemas = {
  subjects: z.object({
    ...meta,
    name: z.string().max(500),
    color: z.string().max(100),
    archived: z.boolean(),
  }),
  tasks: z.object({
    ...meta,
    title: z.string().max(2000),
    subjectId: z.string().nullable(),
    estimate: z.number().int(),
    done: z.number().int(),
    completedAt: num.nullable(),
    day: z.string().max(20).nullable(),
    order: num,
    notes: z.string().max(20000),
  }),
  exams: z.object({
    ...meta,
    name: z.string().max(500),
    subjectId: z.string().nullable(),
    at: num,
  }),
  sessions: z.object({
    ...meta,
    phase: z.enum(["focus", "short", "long"]),
    startedAt: num,
    endedAt: num,
    durationMs: num,
    taskId: z.string().nullable(),
    subjectId: z.string().nullable(),
    roomId: z.string().nullable(),
    note: z.string().max(5000),
  }),
  presets: z.object({
    ...meta,
    name: z.string().max(500),
    mix: z.record(z.string(), num),
    sceneId: z.string().nullable(),
  }),
} satisfies Record<SyncTable, z.ZodType>;

const rows = <T extends z.ZodType>(s: T) => z.array(s).max(MAX_ROWS_PER_TABLE).optional();

export const syncPushSchema = z.object({
  since: num.min(0),
  changes: z.object({
    subjects: rows(rowSchemas.subjects),
    tasks: rows(rowSchemas.tasks),
    exams: rows(rowSchemas.exams),
    sessions: rows(rowSchemas.sessions),
    presets: rows(rowSchemas.presets),
  }),
});

export function parseSyncPush(input: unknown) {
  return syncPushSchema.safeParse(input) as
    | { success: true; data: SyncPush }
    | { success: false; error: z.ZodError };
}

/** LWW: incoming wins only if strictly newer than what is stored. */
export function shouldApply(incomingUpdatedAt: number, storedUpdatedAt: number | null | undefined) {
  return storedUpdatedAt == null || incomingUpdatedAt > storedUpdatedAt;
}

/** Merge rows by id with LWW; returns the rows that changed vs `local`. */
export function lwwMerge<T extends { id: string; updatedAt: number }>(
  local: ReadonlyMap<string, T> | Record<string, T>,
  incoming: readonly T[],
): T[] {
  const get = (id: string) => (local instanceof Map ? local.get(id) : (local as Record<string, T>)[id]);
  const winners = new Map<string, T>();
  for (const row of incoming) {
    const cur = winners.get(row.id) ?? get(row.id);
    if (shouldApply(row.updatedAt, cur?.updatedAt)) winners.set(row.id, row);
  }
  return [...winners.values()];
}
