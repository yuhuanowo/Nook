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
  deletedAt: num.nullable().default(null),
};
// fields added over time default when an older saved row lacks them: one old row must
// never make the whole push fail (it did: every later change on that device stayed unsynced)
const optText = (max: number) => z.string().max(max).nullable().default(null);

export const rowSchemas = {
  subjects: z.object({
    ...meta,
    name: z.string().max(500),
    color: z.string().max(100),
    archived: z.boolean().default(false),
    weeklyGoalMin: num.default(0).transform((n) => Math.max(0, Math.min(100 * 60, Math.round(n)))),
  }),
  tasks: z.object({
    ...meta,
    title: z.string().max(2000),
    subjectId: optText(100),
    estimate: num.default(1).transform((n) => Math.max(0, Math.round(n))),
    done: num.default(0).transform((n) => Math.max(0, Math.round(n))),
    completedAt: num.nullable().default(null),
    day: optText(20),
    order: num.default(0),
    notes: z.string().max(20000).default(""),
    // a time block on its day ("HH:MM"), or not on the timeline
    planAt: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable()
      .default(null)
      .catch(null),
  }),
  exams: z.object({
    ...meta,
    name: z.string().max(500),
    subjectId: optText(100),
    at: num,
  }),
  sessions: z.object({
    ...meta,
    phase: z.enum(["focus", "short", "long"]),
    startedAt: num,
    endedAt: num,
    durationMs: num,
    // rows from before this field were all whole pomodoros
    pomodoro: z.boolean().default(true),
    manual: z.boolean().default(false),
    // how often the page was left during the focus, and for how long (ms)
    leaves: num.default(0).transform((n) => Math.max(0, Math.round(n))),
    awayMs: num.default(0).transform((n) => Math.max(0, Math.round(n))),
    // the student's own rating of the focus: 1 distracted, 2 so-so, 3 focused (anything else: not said)
    rating: z
      .union([z.literal(1), z.literal(2), z.literal(3)])
      .nullable()
      .default(null)
      .catch(null),
    taskId: optText(100),
    subjectId: optText(100),
    roomId: optText(100),
    note: z.string().max(5000).default(""),
  }),
  presets: z.object({
    ...meta,
    name: z.string().max(500),
    mix: z.record(z.string(), num),
    sceneId: optText(100),
  }),
} satisfies Record<SyncTable, z.ZodType>;

const rows = () => z.array(z.unknown()).max(MAX_ROWS_PER_TABLE).optional();

const syncPushSchema = z.object({
  since: num.min(0),
  changes: z.object({
    subjects: rows(),
    tasks: rows(),
    exams: rows(),
    sessions: rows(),
    presets: rows(),
  }),
});

/**
 * The push envelope must be right (cursor, at most MAX_ROWS_PER_TABLE a table); each row is
 * checked on its own: good rows go through, broken ones are left out and listed in `rejected`
 * (the device drops them from its queue instead of retrying the same failing push forever).
 */
export function parseSyncPush(input: unknown): { success: true; data: SyncPush; rejected: { table: SyncTable; id: string | null }[] } | { success: false; error: z.ZodError } {
  const env = syncPushSchema.safeParse(input);
  if (!env.success) return { success: false, error: env.error };
  const changes: Record<string, unknown[]> = {};
  const rejected: { table: SyncTable; id: string | null }[] = [];
  for (const table of Object.keys(rowSchemas) as SyncTable[]) {
    const list = env.data.changes[table];
    if (!list) continue;
    const ok: unknown[] = [];
    for (const row of list) {
      const r = rowSchemas[table].safeParse(row);
      if (r.success) ok.push(r.data);
      else rejected.push({ table, id: typeof (row as { id?: unknown })?.id === "string" ? (row as { id: string }).id : null });
    }
    if (ok.length) changes[table] = ok;
  }
  return { success: true, data: { since: env.data.since, changes } as SyncPush, rejected };
}

/** LWW: incoming wins only if strictly newer than what is stored. */
export function shouldApply(incomingUpdatedAt: number, storedUpdatedAt: number | null | undefined) {
  return storedUpdatedAt == null || incomingUpdatedAt > storedUpdatedAt;
}

/** Merge rows by id with LWW; returns the rows that changed vs `local`. */
export function lwwMerge<T extends { id: string; updatedAt: number }>(local: ReadonlyMap<string, T> | Record<string, T>, incoming: readonly T[]): T[] {
  const get = (id: string) => (local instanceof Map ? local.get(id) : (local as Record<string, T>)[id]);
  const winners = new Map<string, T>();
  for (const row of incoming) {
    const cur = winners.get(row.id) ?? get(row.id);
    if (shouldApply(row.updatedAt, cur?.updatedAt)) winners.set(row.id, row);
  }
  return [...winners.values()];
}
