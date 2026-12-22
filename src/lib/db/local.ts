/**
 * Local-first store (Dexie). Constructed lazily in the browser only, so this
 * module is safe to import during SSR as long as nothing calls `getDb()` on
 * the server. Every write appends to `outbox`; the sync layer drains it.
 */
import { uuid } from "@/lib/uuid";
import Dexie, { type Table } from "dexie";
import type { Exam, FocusSession, MixPreset, Subject, SyncRecordMap, SyncTable, Task } from "./types";

interface OutboxEntry {
  id?: number;
  table: SyncTable;
  rowId: string;
  at: number;
}

class NookDB extends Dexie {
  subjects!: Table<Subject, string>;
  tasks!: Table<Task, string>;
  exams!: Table<Exam, string>;
  sessions!: Table<FocusSession, string>;
  presets!: Table<MixPreset, string>;
  outbox!: Table<OutboxEntry, number>;

  constructor() {
    super("nook");
    this.version(1).stores({
      subjects: "id, updatedAt, deletedAt",
      tasks: "id, day, subjectId, order, updatedAt, deletedAt",
      exams: "id, at, subjectId, updatedAt, deletedAt",
      sessions: "id, startedAt, subjectId, taskId, updatedAt, deletedAt",
      presets: "id, updatedAt, deletedAt",
      outbox: "++id, table, rowId, at",
    });
  }
}

let _db: NookDB | null = null;
/** Browser-only. Throws on the server. */
export function getDb(): NookDB {
  if (typeof window === "undefined") throw new Error("Nook local DB is browser-only");
  return (_db ??= new NookDB());
}

type Editable<T> = Partial<Omit<T, "id" | "userId" | "createdAt" | "updatedAt" | "deletedAt">>;

function tableOf<K extends SyncTable>(name: K): Table<SyncRecordMap[K], string> {
  return getDb()[name] as unknown as Table<SyncRecordMap[K], string>;
}

async function insertRow<K extends SyncTable>(name: K, row: SyncRecordMap[K]): Promise<SyncRecordMap[K]> {
  const db = getDb();
  await db.transaction("rw", tableOf(name), db.outbox, async () => {
    await tableOf(name).put(row);
    await db.outbox.add({ table: name, rowId: row.id, at: Date.now() });
  });
  return row;
}

async function patchRow<K extends SyncTable>(name: K, id: string, patch: Partial<SyncRecordMap[K]>): Promise<void> {
  const db = getDb();
  await db.transaction("rw", tableOf(name), db.outbox, async () => {
    const now = Date.now();
    const n = await tableOf(name).update(id, { ...patch, updatedAt: now } as never);
    if (n) await db.outbox.add({ table: name, rowId: id, at: now });
  });
}

const meta = () => {
  const now = Date.now();
  return { id: uuid(), userId: null, createdAt: now, updatedAt: now, deletedAt: null };
};

/* ---------------- generic ---------------- */
export const softDelete = (table: SyncTable, id: string) => patchRow(table, id, { deletedAt: Date.now() } as never);
export const restore = (table: SyncTable, id: string) => patchRow(table, id, { deletedAt: null } as never);

/* ---------------- subjects ---------------- */
export function createSubject(name: string, color: string) {
  return insertRow("subjects", { ...meta(), name, color, archived: false });
}
export const updateSubject = (id: string, patch: Editable<Subject>) => patchRow("subjects", id, patch);

/* ---------------- tasks ---------------- */
export async function createTask(input: { title: string; day: string | null; subjectId?: string | null; estimate?: number; notes?: string }) {
  const last = await getDb().tasks.orderBy("order").last();
  return insertRow("tasks", {
    ...meta(),
    title: input.title,
    subjectId: input.subjectId ?? null,
    estimate: input.estimate ?? 1,
    done: 0,
    completedAt: null,
    day: input.day,
    order: (last?.order ?? 0) + 1,
    notes: input.notes ?? "",
  });
}
export const updateTask = (id: string, patch: Editable<Task>) => patchRow("tasks", id, patch);
export const setTaskCompleted = (id: string, completed: boolean) => patchRow("tasks", id, { completedAt: completed ? Date.now() : null });

/** Fractional-index order between two neighbours (either may be absent). */
function orderBetween(prev?: number, next?: number): number {
  if (prev == null && next == null) return 1;
  if (prev == null) return (next as number) - 1;
  if (next == null) return prev + 1;
  return (prev + next) / 2;
}
/** Move a task between two neighbour orders. */
export const reorderTask = (id: string, prev?: number, next?: number) => patchRow("tasks", id, { order: orderBetween(prev, next) });

export async function incrementTaskDone(id: string, by = 1) {
  const db = getDb();
  await db.transaction("rw", db.tasks, db.outbox, async () => {
    const t = await db.tasks.get(id);
    if (!t || t.deletedAt) return;
    const now = Date.now();
    await db.tasks.update(id, { done: t.done + by, updatedAt: now });
    await db.outbox.add({ table: "tasks", rowId: id, at: now });
  });
}

/* ---------------- exams ---------------- */
export function createExam(input: { name: string; at: number; subjectId?: string | null }) {
  return insertRow("exams", { ...meta(), name: input.name, at: input.at, subjectId: input.subjectId ?? null });
}
export const updateExam = (id: string, patch: Editable<Exam>) => patchRow("exams", id, patch);

/* ---------------- sessions ---------------- */
export function createSession(input: Omit<FocusSession, keyof ReturnType<typeof meta>> & { note?: string }) {
  return insertRow("sessions", { ...meta(), ...input, note: input.note ?? "" });
}
/**
 * Keep a stretch the timer measured, once: null when another tab has kept the same one. Two windows in view end a
 * phase in the same instant, before either can read what the other saved; the database takes them one at a time.
 */
export function recordSession(input: Parameters<typeof createSession>[0]) {
  const db = getDb();
  return db.transaction("rw", db.sessions, db.outbox, async () => {
    const same = await db.sessions
      .where("startedAt")
      .equals(input.startedAt)
      .filter((x) => x.endedAt === input.endedAt && x.phase === input.phase)
      .first();
    return same ? null : createSession(input);
  });
}
export const updateSession = (id: string, patch: Editable<FocusSession>) => patchRow("sessions", id, patch);

/* ---------------- presets ---------------- */

/* ---------------- outbox ---------------- */
