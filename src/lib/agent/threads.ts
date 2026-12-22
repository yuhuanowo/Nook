import { and, asc, desc, eq } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { companionMessages, companionThreads } from "@/lib/db/schema";
import { purgeSession } from "./disk";
import type { StoredMessage, ThreadSummary } from "./protocol";

/** Conversations with the companion, kept per account so they follow you between devices. */

export async function ensureThread(userId: string, id: string, at = Date.now()) {
  const db = getServerDb();
  const [row] = await db.select({ userId: companionThreads.userId }).from(companionThreads).where(eq(companionThreads.id, id));
  if (row && row.userId !== userId) throw new Error("thread belongs to someone else");
  if (!row) await db.insert(companionThreads).values({ id, userId, title: "", createdAt: at, updatedAt: at }).onConflictDoNothing();
}

export async function listThreads(userId: string, limit = 40): Promise<ThreadSummary[]> {
  return getServerDb()
    .select({ id: companionThreads.id, title: companionThreads.title, updatedAt: companionThreads.updatedAt })
    .from(companionThreads)
    .where(eq(companionThreads.userId, userId))
    .orderBy(desc(companionThreads.updatedAt))
    .limit(limit);
}

export async function getThread(userId: string, id: string) {
  const [row] = await getServerDb()
    .select()
    .from(companionThreads)
    .where(and(eq(companionThreads.id, id), eq(companionThreads.userId, userId)));
  return row ?? null;
}

export async function getMessages(userId: string, threadId: string, limit = 400): Promise<StoredMessage[]> {
  const rows = await getServerDb()
    .select()
    .from(companionMessages)
    .where(and(eq(companionMessages.threadId, threadId), eq(companionMessages.userId, userId)))
    .orderBy(asc(companionMessages.createdAt))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, role: r.role, text: r.text, createdAt: r.createdAt, data: r.data as StoredMessage["data"] }));
}

export async function addMessage(userId: string, threadId: string, m: StoredMessage) {
  const db = getServerDb();
  await db
    .insert(companionMessages)
    .values({ id: m.id, threadId, userId, role: m.role, text: m.text, data: m.data, createdAt: m.createdAt })
    .onConflictDoUpdate({ target: companionMessages.id, set: { text: m.text, data: m.data } });
  await db
    .update(companionThreads)
    .set({ updatedAt: m.createdAt })
    .where(and(eq(companionThreads.id, threadId), eq(companionThreads.userId, userId)));
}

/** Merge into a message's data (undo, feedback, an answered question). */
export async function patchMessage(userId: string, threadId: string, id: string, patch: Partial<StoredMessage["data"]>) {
  const db = getServerDb();
  const [row] = await db
    .select({ data: companionMessages.data })
    .from(companionMessages)
    .where(and(eq(companionMessages.id, id), eq(companionMessages.threadId, threadId), eq(companionMessages.userId, userId)));
  if (!row) return null;
  const data = { ...(row.data as StoredMessage["data"]), ...patch };
  await db.update(companionMessages).set({ data }).where(eq(companionMessages.id, id));
  return data;
}

export async function setTitle(userId: string, id: string, title: string) {
  await getServerDb()
    .update(companionThreads)
    .set({ title: title.slice(0, 60) })
    .where(and(eq(companionThreads.id, id), eq(companionThreads.userId, userId)));
}

export async function deleteThread(userId: string, id: string) {
  const thread = await getThread(userId, id);
  await getServerDb()
    .delete(companionThreads)
    .where(and(eq(companionThreads.id, id), eq(companionThreads.userId, userId)));
  // the transcript goes with the thread (rows in the database, the CLI's copy on disk)
  if (thread?.sessionId) await purgeSession(userId, thread.sessionId);
}

export async function setSessionId(userId: string, id: string, sessionId: string) {
  await getServerDb()
    .update(companionThreads)
    .set({ sessionId })
    .where(and(eq(companionThreads.id, id), eq(companionThreads.userId, userId)));
}

/** A copy of a thread up to (and including) one message, for "branch from here". */
export async function copyThread(userId: string, fromId: string, upTo: string, newId: string, sessionId: string, title: string) {
  const msgs = await getMessages(userId, fromId);
  const at = msgs.findIndex((m) => m.id === upTo);
  const keep = at >= 0 ? msgs.slice(0, at + 1) : msgs;
  const now = Date.now();
  await getServerDb()
    .insert(companionThreads)
    .values({ id: newId, userId, title: title.slice(0, 60), createdAt: now, updatedAt: now, sessionId, distilledAt: now });
  for (const m of keep) await addMessage(userId, newId, { ...m, id: crypto.randomUUID() });
  return keep.length;
}

export type UsageTotals = { cost: number; models: Record<string, { in: number; out: number; cost: number }> };

/** The SDK session's running usage totals last seen for this thread (see LiveSession.account). */
export async function threadTotals(userId: string, threadId: string): Promise<UsageTotals | null> {
  const [r] = await getServerDb()
    .select({ t: companionThreads.usageTotals })
    .from(companionThreads)
    .where(and(eq(companionThreads.userId, userId), eq(companionThreads.id, threadId)));
  return r?.t ?? null;
}

export async function saveThreadTotals(userId: string, threadId: string, t: UsageTotals) {
  await getServerDb()
    .update(companionThreads)
    .set({ usageTotals: t })
    .where(and(eq(companionThreads.userId, userId), eq(companionThreads.id, threadId)));
}
