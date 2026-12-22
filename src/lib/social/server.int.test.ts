/**
 * Against the real database: things two people do at the same moment.
 *   set -a; . ./.env.local; set +a; pnpm vitest run social/server.int
 */
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("friends and groups under concurrency (real database)", () => {
  const ids: string[] = [];
  const schema = async () => await import("@/lib/db/schema");
  const db = async () => (await import("@/lib/db/server")).getServerDb();
  /** a user with a friend code, straight into the tables (no sign-up flow needed here) */
  const person = async () => {
    const s = await schema();
    const id = randomUUID();
    ids.push(id);
    const code = randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    await (await db()).insert(s.user).values({ id, name: `p-${id.slice(0, 6)}`, email: `${id}@example.com` });
    await (await db()).insert(s.profiles).values({ userId: id, friendCode: code, createdAt: Date.now() });
    return { id, code };
  };

  afterAll(async () => {
    const s = await schema();
    if (ids.length) await (await db()).delete(s.user).where(inArray(s.user.id, ids));
  });

  it("two people adding each other at the same moment become friends (both used to wait forever)", async () => {
    const { addFriend } = await import("./server");
    const s = await schema();
    for (let round = 0; round < 5; round++) {
      const [a, b] = [await person(), await person()];
      await Promise.all([addFriend(a.id, b.code), addFriend(b.id, a.code)]);
      const rows = await (
        await db()
      )
        .select()
        .from(s.friendships)
        .where(inArray(s.friendships.userId, [a.id, b.id]));
      expect(rows.map((r) => r.status).sort()).toEqual(["accepted", "accepted"]);
    }
  });

  it("a group never takes more members than it holds, however many join at once", async () => {
    const { createGroup, joinGroup } = await import("./server");
    const s = await schema();
    const owner = await person();
    const gid = await createGroup(owner.id, "concurrency", 600);
    const [g] = await (
      await db()
    )
      .select()
      .from(s.groups)
      .where(inArray(s.groups.id, [gid]));
    const joiners = await Promise.all(Array.from({ length: 55 }, () => person()));
    await Promise.allSettled(joiners.map((p) => joinGroup(p.id, g.inviteCode)));
    const members = await (
      await db()
    )
      .select()
      .from(s.groupMembers)
      .where(inArray(s.groupMembers.groupId, [gid]));
    expect(members.length).toBe(50);
  });
});
