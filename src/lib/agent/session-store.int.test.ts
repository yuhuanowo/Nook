/**
 * Against the real database (DATABASE_URL, e.g. from .env.local):
 *   set -a; . ./.env.local; set +a; pnpm vitest run session-store.int
 * Transcript rows belong to a person: only they can read them back, and they go with the thread and the account.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("companion transcripts (real database)", { timeout: 30_000 }, () => {
  const ids: string[] = [];
  const key = (sessionId: string) => ({ projectKey: "-test-project", sessionId });
  const db = async () => (await import("@/lib/db/server")).getServerDb();
  const s = () => import("@/lib/db/schema");
  async function person() {
    const { user } = await s();
    const id = `t-${randomUUID()}`;
    await (await db()).insert(user).values({ id, name: "t", email: `${id}@example.com`, emailVerified: false, createdAt: new Date(), updatedAt: new Date() });
    ids.push(id);
    return id;
  }
  const rows = async (sessionId: string) => {
    const { companionSessionEntries: e } = await s();
    return (await db()).select().from(e).where(eq(e.sessionId, sessionId));
  };

  afterAll(async () => {
    const { user } = await s();
    await (await db()).delete(user).where(inArray(user.id, ids));
  });

  it("is read back only by its owner, and only a signed-out store reads signed-out rows", async () => {
    const { postgresSessionStore } = await import("./session-store");
    const a = await person();
    const b = await person();
    const sid = randomUUID();
    await postgresSessionStore(a).append(key(sid), [{ type: "user", uuid: randomUUID(), message: "hi" } as never]);
    expect((await postgresSessionStore(a).load(key(sid)))?.length).toBe(1);
    expect(await postgresSessionStore(b).load(key(sid))).toBeNull();
    expect(await postgresSessionStore(null).load(key(sid))).toBeNull();
    // someone else's delete reaches nothing
    await postgresSessionStore(b).delete?.(key(sid));
    expect(await rows(sid)).toHaveLength(1);
    expect((await rows(sid))[0].userId).toBe(a);
  });

  it("goes with the account (cascade)", async () => {
    const { postgresSessionStore } = await import("./session-store");
    const { user } = await s();
    const a = await person();
    const sid = randomUUID();
    await postgresSessionStore(a).append(key(sid), [{ type: "user", uuid: randomUUID() } as never]);
    await (await db()).delete(user).where(eq(user.id, a));
    expect(await rows(sid)).toEqual([]);
  });

  it("goes with the thread: rows and the CLI's file", async () => {
    const { postgresSessionStore } = await import("./session-store");
    const { companionThreads } = await s();
    const { deleteThread } = await import("./threads");
    const { agentDirs } = await import("./env");
    const { mkdirSync, writeFileSync, existsSync } = await import("node:fs");
    const path = await import("node:path");
    const a = await person();
    const sid = randomUUID();
    const tid = randomUUID();
    await (await db()).insert(companionThreads).values({ id: tid, userId: a, createdAt: 1, updatedAt: 1, sessionId: sid });
    await postgresSessionStore(a).append(key(sid), [{ type: "user", uuid: randomUUID() } as never]);
    const dir = path.join(agentDirs().config, "projects", "-test-project");
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${sid}.jsonl`);
    writeFileSync(file, "{}");
    await deleteThread(a, tid);
    expect(await rows(sid)).toEqual([]);
    expect(existsSync(file)).toBe(false);
  });
});
