import { and, asc, eq, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { agentMemory } from "@/lib/db/schema";

/** What the companion keeps about a signed-in student between conversations. */
export const MEMORY_MAX_KEYS = 30;
export const MEMORY_MAX_VALUE = 300;

export async function readMemory(userId: string) {
  return getServerDb().select({ key: agentMemory.key, value: agentMemory.value, updatedAt: agentMemory.updatedAt }).from(agentMemory).where(eq(agentMemory.userId, userId)).orderBy(asc(agentMemory.key));
}

export async function remember(userId: string, key: string, value: string) {
  const db = getServerDb();
  const k = key.trim().slice(0, 40);
  const v = value.trim().slice(0, MEMORY_MAX_VALUE);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(agentMemory).where(eq(agentMemory.userId, userId));
  const [exists] = await db.select({ k: agentMemory.key }).from(agentMemory).where(and(eq(agentMemory.userId, userId), eq(agentMemory.key, k)));
  if (!exists && Number(n) >= MEMORY_MAX_KEYS) return false;
  await db
    .insert(agentMemory)
    .values({ userId, key: k, value: v, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: [agentMemory.userId, agentMemory.key], set: { value: v, updatedAt: Date.now() } });
  return true;
}

export async function forget(userId: string, key?: string) {
  const db = getServerDb();
  await db.delete(agentMemory).where(key ? and(eq(agentMemory.userId, userId), eq(agentMemory.key, key)) : eq(agentMemory.userId, userId));
}
