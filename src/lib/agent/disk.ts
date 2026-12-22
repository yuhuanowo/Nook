import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { and, eq, isNull, lt } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { companionSessionEntries, companionThreads } from "@/lib/db/schema";
import { agentDirs } from "./env";
import { logFailure } from "@/lib/log";

/*
 * The CLI writes each session to its own config dir (<config>/projects/<project>/<id>.jsonl, and a <id>/ folder for
 * subagents). Those files are scratch: Postgres (SessionStore) is the source of truth, so they go when a thread,
 * an account or a day-old file says they should.
 */

const ID = /^[A-Za-z0-9_-]{8,80}$/;
const DAY = 24 * 3600_000;

/** Remove one session's files from every project folder. Ignores ids that aren't plain ids (they end up in a path). */
export async function removeSessionFiles(sessionId: string, root = agentDirs().config): Promise<void> {
  if (!ID.test(sessionId)) return;
  const projects = path.join(root, "projects");
  const dirs = await readdir(projects).catch(() => [] as string[]);
  await Promise.all(dirs.flatMap((d) => [rm(path.join(projects, d, `${sessionId}.jsonl`), { force: true }), rm(path.join(projects, d, sessionId), { recursive: true, force: true })]));
}

/** At start: drop transcript files not touched for a day, and signed-out transcripts in the database that old. */
export async function sweepAgentDisk(maxAgeMs = DAY, root = agentDirs().config): Promise<number> {
  const projects = path.join(root, "projects");
  const cutoff = Date.now() - maxAgeMs;
  let n = 0;
  for (const d of await readdir(projects).catch(() => [] as string[])) {
    for (const f of await readdir(path.join(projects, d)).catch(() => [] as string[])) {
      const p = path.join(projects, d, f);
      const st = await stat(p).catch(() => null);
      if (st && st.mtimeMs < cutoff) {
        await rm(p, { recursive: true, force: true });
        n++;
      }
    }
  }
  if (process.env.DATABASE_URL)
    await getServerDb()
      .delete(companionSessionEntries)
      .where(and(isNull(companionSessionEntries.userId), lt(companionSessionEntries.at, cutoff)))
      .catch(logFailure("clearing old guest transcripts"));
  return n;
}

/** The SDK session ids of a person's threads. */
async function sessionIdsOf(userId: string): Promise<string[]> {
  const rows = await getServerDb().select({ s: companionThreads.sessionId }).from(companionThreads).where(eq(companionThreads.userId, userId));
  return rows.map((r) => r.s).filter((s): s is string => !!s);
}

/** Everything of one session: its rows in the database (the owner's only) and its files. */
export async function purgeSession(userId: string, sessionId: string): Promise<void> {
  await getServerDb()
    .delete(companionSessionEntries)
    .where(and(eq(companionSessionEntries.sessionId, sessionId), eq(companionSessionEntries.userId, userId)));
  await removeSessionFiles(sessionId);
}

/** Before an account goes (self-service or an admin): its sessions' files, and any session still open. Rows go with the account. */
export async function purgeUserTranscripts(userId: string): Promise<void> {
  const ids = await sessionIdsOf(userId);
  const { closeSessionsOf } = await import("./session");
  closeSessionsOf(userId);
  await Promise.all(ids.map((id) => removeSessionFiles(id)));
}
