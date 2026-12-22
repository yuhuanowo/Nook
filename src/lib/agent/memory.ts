import { and, asc, desc, eq, ilike, isNull, lte, or, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { agentMemory, companionEpisodes, companionFollowups } from "@/lib/db/schema";
import { logFailure } from "@/lib/log";

/*
 * What the companion knows about a signed-in student:
 *   profile    facts, preferences and goals (key → value), written by `remember` and by distillation
 *   episodes   what each conversation was about (distillation), searched by `recall`
 *   followups  things it said it would come back to
 */

const MEMORY_MAX_KEYS = 60;
const MEMORY_MAX_VALUE = 300;
export type MemoryKind = "fact" | "preference" | "goal";
export interface MemoryItem {
  key: string;
  value: string;
  kind: MemoryKind;
  updatedAt: number;
}

export async function readMemory(userId: string): Promise<MemoryItem[]> {
  return getServerDb()
    .select({ key: agentMemory.key, value: agentMemory.value, kind: agentMemory.kind, updatedAt: agentMemory.updatedAt })
    .from(agentMemory)
    .where(eq(agentMemory.userId, userId))
    .orderBy(asc(agentMemory.kind), asc(agentMemory.key));
}

export async function remember(userId: string, key: string, value: string, kind: MemoryKind = "fact") {
  const db = getServerDb();
  const k = key.trim().slice(0, 40);
  const v = value.trim().slice(0, MEMORY_MAX_VALUE);
  if (!k || !v) return false;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(agentMemory)
    .where(eq(agentMemory.userId, userId));
  const [exists] = await db
    .select({ k: agentMemory.key })
    .from(agentMemory)
    .where(and(eq(agentMemory.userId, userId), eq(agentMemory.key, k)));
  if (!exists && Number(n) >= MEMORY_MAX_KEYS) return false;
  const now = Date.now();
  await db
    .insert(agentMemory)
    .values({ userId, key: k, value: v, kind, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: [agentMemory.userId, agentMemory.key], set: { value: v, kind, updatedAt: now } });
  return true;
}

export async function forget(userId: string, key?: string) {
  const db = getServerDb();
  await db.delete(agentMemory).where(key ? and(eq(agentMemory.userId, userId), eq(agentMemory.key, key)) : eq(agentMemory.userId, userId));
}

/* ---------------- episodes ---------------- */

export interface Episode {
  id: string;
  day: string;
  summary: string;
  mood: string;
  createdAt: number;
}

export async function addEpisode(userId: string, e: { threadId: string | null; day: string; summary: string; mood?: string }) {
  const id = crypto.randomUUID();
  await getServerDb()
    .insert(companionEpisodes)
    .values({ id, userId, threadId: e.threadId, day: e.day, summary: e.summary.slice(0, 1200), mood: (e.mood ?? "").slice(0, 40), createdAt: Date.now() });
  // its meaning, for recall (quietly skipped without an embedding model)
  void import("@/lib/study/embed")
    .then(({ embed }) => embed([e.summary.slice(0, 1200)]))
    .then((v) => v && getServerDb().update(companionEpisodes).set({ embedding: v.vectors[0] }).where(eq(companionEpisodes.id, id)))
    .catch(logFailure("embedding a companion episode for recall"));
  return id;
}

export async function recentEpisodes(userId: string, n = 3): Promise<Episode[]> {
  return getServerDb()
    .select({ id: companionEpisodes.id, day: companionEpisodes.day, summary: companionEpisodes.summary, mood: companionEpisodes.mood, createdAt: companionEpisodes.createdAt })
    .from(companionEpisodes)
    .where(eq(companionEpisodes.userId, userId))
    .orderBy(desc(companionEpisodes.createdAt))
    .limit(n);
}

export async function deleteEpisode(userId: string, id?: string) {
  await getServerDb()
    .delete(companionEpisodes)
    .where(id ? and(eq(companionEpisodes.userId, userId), eq(companionEpisodes.id, id)) : eq(companionEpisodes.userId, userId));
}

/** Words to search for: latin words as they are, CJK runs cut into 2-character pieces (no spaces to split on). */
export function searchTerms(query: string): string[] {
  const out = new Set<string>();
  for (const w of query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (/\p{Script=Han}/u.test(w)) {
      const chars = [...w];
      if (chars.length <= 2) out.add(w);
      else for (let i = 0; i + 1 < chars.length; i++) out.add(chars[i] + chars[i + 1]);
    } else if (w.length >= 2) out.add(w);
  }
  return [...out].slice(0, 12);
}

/**
 * Search older episodes and the profile. Postgres full-text (the 'simple' config) finds latin words;
 * CJK has no spaces, so its 2-character pieces are matched as substrings and ranked by how many hit.
 */
export async function recall(userId: string, query: string, limit = 5) {
  const terms = searchTerms(query);
  if (!terms.length) return { episodes: [], facts: [] };
  const db = getServerDb();
  const hits = sql<number>`(${sql.join(
    terms.map((t) => sql`(case when ${companionEpisodes.summary} ilike ${"%" + t + "%"} then 1 else 0 end)`),
    sql` + `,
  )}) + ts_rank(to_tsvector('simple', ${companionEpisodes.summary}), plainto_tsquery('simple', ${query}))`;
  const episodes = await db
    .select({ day: companionEpisodes.day, summary: companionEpisodes.summary, mood: companionEpisodes.mood, score: hits })
    .from(companionEpisodes)
    .where(
      and(
        eq(companionEpisodes.userId, userId),
        or(sql`to_tsvector('simple', ${companionEpisodes.summary}) @@ plainto_tsquery('simple', ${query})`, ...terms.map((t) => ilike(companionEpisodes.summary, `%${t}%`))),
      ),
    )
    .orderBy(desc(hits), desc(companionEpisodes.createdAt))
    .limit(limit);
  const facts = await db
    .select({ key: agentMemory.key, value: agentMemory.value, kind: agentMemory.kind })
    .from(agentMemory)
    .where(and(eq(agentMemory.userId, userId), or(...terms.flatMap((t) => [ilike(agentMemory.key, `%${t}%`), ilike(agentMemory.value, `%${t}%`)]))))
    .limit(limit);
  // by meaning too, when episodes carry embeddings: "那次講微分的" finds "導數的練習"
  const { embed, cosine } = await import("@/lib/study/embed");
  const q = await embed([query], { timeoutMs: 6000 }).catch(() => null);
  if (q) {
    const near = await db
      .select({ day: companionEpisodes.day, summary: companionEpisodes.summary, mood: companionEpisodes.mood, embedding: companionEpisodes.embedding })
      .from(companionEpisodes)
      .where(and(eq(companionEpisodes.userId, userId), sql`${companionEpisodes.embedding} is not null`));
    const seen = new Set(episodes.map((e) => e.summary));
    const extra = near
      .map((e) => ({ ...e, c: cosine(q.vectors[0], e.embedding ?? []) }))
      .filter((e) => e.c > 0.55 && !seen.has(e.summary))
      .sort((a, b) => b.c - a.c)
      .slice(0, Math.max(0, limit - episodes.length) + 2);
    episodes.push(...extra.map((e) => ({ day: e.day, summary: e.summary, mood: e.mood, score: e.c })));
  }
  return { episodes: episodes.slice(0, limit + 2).map((e) => ({ day: e.day, summary: e.summary, mood: e.mood })), facts };
}

/* ---------------- follow-ups ---------------- */

export async function addFollowup(userId: string, f: { threadId: string | null; at: number | null; why: string }) {
  const id = crypto.randomUUID();
  await getServerDb()
    .insert(companionFollowups)
    .values({ id, userId, threadId: f.threadId, at: f.at, why: f.why.slice(0, 200), createdAt: Date.now() });
  return id;
}

/** Open follow-ups due by now (null `at` = at the next fitting moment, so always offered). */
export async function dueFollowups(userId: string, now = Date.now()) {
  return getServerDb()
    .select({ id: companionFollowups.id, at: companionFollowups.at, why: companionFollowups.why, threadId: companionFollowups.threadId })
    .from(companionFollowups)
    .where(and(eq(companionFollowups.userId, userId), isNull(companionFollowups.doneAt), or(isNull(companionFollowups.at), lte(companionFollowups.at, now))))
    .orderBy(asc(companionFollowups.createdAt))
    .limit(5);
}

export async function openFollowups(userId: string) {
  return getServerDb()
    .select({ id: companionFollowups.id, at: companionFollowups.at, why: companionFollowups.why })
    .from(companionFollowups)
    .where(and(eq(companionFollowups.userId, userId), isNull(companionFollowups.doneAt)))
    .orderBy(asc(companionFollowups.createdAt))
    .limit(20);
}

export async function finishFollowup(userId: string, id: string) {
  await getServerDb()
    .update(companionFollowups)
    .set({ doneAt: Date.now() })
    .where(and(eq(companionFollowups.userId, userId), eq(companionFollowups.id, id)));
}
