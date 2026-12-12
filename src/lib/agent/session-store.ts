import type { SessionKey, SessionStore, SessionStoreEntry } from "@anthropic-ai/claude-agent-sdk";
import { and, asc, eq, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { companionSessionEntries } from "@/lib/db/schema";

/*
 * The Agent SDK's SessionStore on Postgres. The CLI still writes each session to its
 * own config dir (a scratch dir in the container); every entry is mirrored here, and
 * a resume on any server (after a deploy, on another device) loads it back from here.
 */

const sub = (k: { subpath?: string }) => k.subpath ?? "";

export function postgresSessionStore(): SessionStore {
  return {
    async append(key: SessionKey, entries: SessionStoreEntry[]) {
      if (!entries.length) return;
      const at = Date.now();
      const rows = entries.map((e) => ({ projectKey: key.projectKey, sessionId: key.sessionId, subpath: sub(key), uuid: typeof e.uuid === "string" ? e.uuid : null, entry: e, at }));
      // uuid is the idempotency key (retries, imports); entries without one (titles, tags) just append
      await getServerDb().insert(companionSessionEntries).values(rows).onConflictDoNothing();
    },
    async load(key: SessionKey) {
      const rows = await getServerDb()
        .select({ entry: companionSessionEntries.entry })
        .from(companionSessionEntries)
        .where(and(eq(companionSessionEntries.projectKey, key.projectKey), eq(companionSessionEntries.sessionId, key.sessionId), eq(companionSessionEntries.subpath, sub(key))))
        .orderBy(asc(companionSessionEntries.seq));
      return rows.length ? rows.map((r) => r.entry as SessionStoreEntry) : null;
    },
    async listSessions(projectKey: string) {
      const rows = await getServerDb()
        .select({ sessionId: companionSessionEntries.sessionId, mtime: sql<number>`max(${companionSessionEntries.at})` })
        .from(companionSessionEntries)
        .where(and(eq(companionSessionEntries.projectKey, projectKey), eq(companionSessionEntries.subpath, "")))
        .groupBy(companionSessionEntries.sessionId);
      return rows.map((r) => ({ sessionId: r.sessionId, mtime: Number(r.mtime) }));
    },
    async delete(key: SessionKey) {
      const where = key.subpath
        ? and(eq(companionSessionEntries.projectKey, key.projectKey), eq(companionSessionEntries.sessionId, key.sessionId), eq(companionSessionEntries.subpath, key.subpath))
        : and(eq(companionSessionEntries.projectKey, key.projectKey), eq(companionSessionEntries.sessionId, key.sessionId));
      await getServerDb().delete(companionSessionEntries).where(where);
    },
    async listSubkeys(key: { projectKey: string; sessionId: string }) {
      const rows = await getServerDb()
        .selectDistinct({ subpath: companionSessionEntries.subpath })
        .from(companionSessionEntries)
        .where(and(eq(companionSessionEntries.projectKey, key.projectKey), eq(companionSessionEntries.sessionId, key.sessionId)));
      return rows.map((r) => r.subpath).filter(Boolean);
    },
  };
}
