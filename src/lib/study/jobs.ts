import { randomUUID } from "node:crypto";
import { and, desc, eq, lt } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { studyJobs } from "@/lib/db/schema";
import { code, StudyError } from "./codes";
import { logFailure } from "@/lib/log";

/*
 * Background work: a job is a row with steps and a progress number, run in this server process
 * while the student keeps using Nook. The panel polls the row; when it finishes it is shown once
 * as a nudge. A job still "running" long after its last update was cut off by a restart.
 */

export type Step = { label: string; state: "pending" | "running" | "done" | "failed"; detail?: string };
type Job = typeof studyJobs.$inferSelect;

const STALE = 10 * 60_000;
const g = globalThis as { __nookJobs?: Map<string, AbortController> };
const live = (g.__nookJobs ??= new Map());

export interface JobCtx {
  id: string;
  signal: AbortSignal;
  /** Replace the step list (labels decided up front, or grown as work is found). */
  setSteps(steps: Step[]): Promise<void>;
  /** Mark one step; progress is how many steps are done. */
  step(i: number, state: Step["state"], detail?: string): Promise<void>;
  progress(p: number): Promise<void>;
  /** Still at it, with nothing new to show. */
  alive(): Promise<void>;
}

/** Start a job and return its id at once; `work` runs in the background. */
export async function startJob<T extends Record<string, unknown>>(
  userId: string,
  meta: { kind: string; title: string; threadId?: string | null; steps: string[] },
  work: (ctx: JobCtx) => Promise<T>,
): Promise<string> {
  const id = randomUUID();
  const now = Date.now();
  let steps: Step[] = meta.steps.map((label) => ({ label, state: "pending" }));
  const db = getServerDb();
  await db.insert(studyJobs).values({ id, userId, threadId: meta.threadId ?? null, kind: meta.kind, title: meta.title, steps, createdAt: now, updatedAt: now });
  const ac = new AbortController();
  live.set(id, ac);
  // one after another: two at once could land the other way round and leave an older step list
  let last: Promise<unknown> = Promise.resolve();
  const save = (patch: Partial<Job>): Promise<void> => {
    const mine = last.catch(() => {}).then(() => write(patch));
    last = mine;
    return mine;
  };
  const write = (patch: Partial<Job>) =>
    db
      .update(studyJobs)
      .set({ ...patch, updatedAt: Date.now() })
      .where(eq(studyJobs.id, id))
      .then(() => {});
  const done = () => steps.filter((s) => s.state === "done").length / Math.max(1, steps.length);
  const ctx: JobCtx = {
    id,
    signal: ac.signal,
    async setSteps(next) {
      steps = next;
      await save({ steps, progress: done() });
    },
    async step(i, state, detail) {
      if (!steps[i]) return;
      steps = steps.map((s, k) => (k === i ? { ...s, state, ...(detail !== undefined ? { detail } : {}) } : s));
      await save({ steps, progress: done() });
    },
    progress: (p) => save({ progress: Math.max(0, Math.min(1, p)) }),
    alive: () => save({}),
  };
  void (async () => {
    try {
      const result = await work(ctx);
      await save({
        status: ac.signal.aborted ? "cancelled" : "done",
        progress: 1,
        result,
        steps: steps.map((s) => (s.state === "pending" || s.state === "running" ? { ...s, state: ac.signal.aborted ? s.state : "done" } : s)),
      });
    } catch (e) {
      const msg = e instanceof StudyError ? e.text : e instanceof Error ? e.message : String(e);
      await save({ status: ac.signal.aborted ? "cancelled" : "failed", error: msg.slice(0, 500), steps: steps.map((s) => (s.state === "running" ? { ...s, state: "failed" } : s)) }).catch(
        logFailure("saving a failed job's state (it may show as running)"),
      );
    } finally {
      live.delete(id);
    }
  })();
  return id;
}

export async function listJobs(userId: string, limit = 20): Promise<Job[]> {
  const db = getServerDb();
  // cut off by a restart: say so instead of spinning forever
  await db
    .update(studyJobs)
    .set({ status: "failed", error: code("restarted"), updatedAt: Date.now() })
    .where(and(eq(studyJobs.userId, userId), eq(studyJobs.status, "running"), lt(studyJobs.updatedAt, Date.now() - STALE)));
  return db.select().from(studyJobs).where(eq(studyJobs.userId, userId)).orderBy(desc(studyJobs.createdAt)).limit(limit);
}

export async function getJob(userId: string, id: string): Promise<Job | null> {
  const [j] = await getServerDb()
    .select()
    .from(studyJobs)
    .where(and(eq(studyJobs.userId, userId), eq(studyJobs.id, id)));
  return j ?? null;
}

export async function cancelJob(userId: string, id: string): Promise<boolean> {
  const j = await getJob(userId, id);
  if (!j || j.status !== "running") return false;
  live.get(id)?.abort();
  await getServerDb().update(studyJobs).set({ status: "cancelled", updatedAt: Date.now() }).where(eq(studyJobs.id, id));
  return true;
}

export async function markSeen(userId: string, id: string) {
  await getServerDb()
    .update(studyJobs)
    .set({ seen: true })
    .where(and(eq(studyJobs.userId, userId), eq(studyJobs.id, id)));
}
