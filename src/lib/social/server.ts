import { and, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { makeCode, normaliseCode, weekStart } from "./code";
import type { FriendRow, GroupRow, PublicUser, SocialState } from "./types";

type Db = ReturnType<typeof getServerDb>;
const MAX_FRIENDS = 200;
const MAX_GROUPS = 20;
const MAX_GROUP_SIZE = 50;

/** A social failure: `key` is a path in the `api` catalogue (social.<name>), `values` fill it in. */
export class SocialError extends Error {
  constructor(
    public code: string,
    public key: string,
    public status = 400,
    public values?: Record<string, number>,
  ) {
    super(key);
  }
}

/** The caller's friend code, created on first use (retries on the rare collision). */
export async function ensureProfile(db: Db, userId: string) {
  const [row] = await db.select().from(s.profiles).where(eq(s.profiles.userId, userId));
  if (row) return row;
  for (let i = 0; i < 5; i++) {
    const [made] = await db.insert(s.profiles).values({ userId, friendCode: makeCode(), createdAt: Date.now() }).onConflictDoNothing().returning();
    if (made) return made;
    const [again] = await db.select().from(s.profiles).where(eq(s.profiles.userId, userId));
    if (again) return again;
  }
  throw new SocialError("code", "social.code", 500);
}

/** Focus minutes per user since `from` (and since `today`), from synced sessions. */
async function minutes(db: Db, ids: string[], from: number, today: number) {
  const out = new Map<string, { week: number; today: number }>();
  if (!ids.length) return out;
  const rows = await db
    .select({
      userId: s.focusSessions.userId,
      week: sql<number>`coalesce(sum(${s.focusSessions.durationMs}), 0)`,
      today: sql<number>`coalesce(sum(case when ${s.focusSessions.startedAt} >= ${today} then ${s.focusSessions.durationMs} else 0 end), 0)`,
    })
    .from(s.focusSessions)
    .where(and(inArray(s.focusSessions.userId, ids), eq(s.focusSessions.phase, "focus"), gte(s.focusSessions.startedAt, from), isNull(s.focusSessions.deletedAt)))
    .groupBy(s.focusSessions.userId);
  for (const r of rows) out.set(r.userId!, { week: Math.round(Number(r.week) / 60_000), today: Math.round(Number(r.today) / 60_000) });
  return out;
}

async function publicUsers(db: Db, ids: string[]) {
  if (!ids.length) return new Map<string, PublicUser>();
  const rows = await db.select({ id: s.user.id, name: s.user.name, image: s.user.image }).from(s.user).where(inArray(s.user.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

export async function socialState(userId: string, offsetMin: number): Promise<SocialState> {
  const db = getServerDb();
  const profile = await ensureProfile(db, userId);
  const now = Date.now();
  const from = weekStart(now, offsetMin);
  const local = new Date(now + offsetMin * 60_000);
  local.setUTCHours(0, 0, 0, 0);
  const today = local.getTime() - offsetMin * 60_000;

  const links = await db
    .select()
    .from(s.friendships)
    .where(or(eq(s.friendships.userId, userId), and(eq(s.friendships.friendId, userId), eq(s.friendships.status, "pending"))));
  const rel = new Map<string, FriendRow["status"]>();
  for (const l of links) {
    if (l.userId === userId) rel.set(l.friendId, l.status === "accepted" ? "friend" : "outgoing");
    else if (!rel.has(l.userId)) rel.set(l.userId, "incoming");
  }

  const memberships = await db.select().from(s.groupMembers).where(eq(s.groupMembers.userId, userId));
  const groupIds = memberships.map((m) => m.groupId);
  const groups = groupIds.length ? await db.select().from(s.groups).where(inArray(s.groups.id, groupIds)) : [];
  const allMembers = groupIds.length ? await db.select().from(s.groupMembers).where(inArray(s.groupMembers.groupId, groupIds)) : [];

  const ids = [...new Set([userId, ...rel.keys(), ...allMembers.map((m) => m.userId)])];
  const people = await publicUsers(db, ids);
  // minutes only for people who agreed to see each other: friends and fellow group members
  const visible = [userId, ...[...rel].filter(([, st]) => st === "friend").map(([id]) => id), ...allMembers.map((m) => m.userId)];
  const mins = await minutes(db, [...new Set(visible)], from, today);
  const m = (id: string) => mins.get(id) ?? { week: 0, today: 0 };
  const me = people.get(userId)!;

  const friends: FriendRow[] = [...rel]
    .filter(([id]) => people.has(id))
    .map(([id, status]) => ({ ...people.get(id)!, status, weekMinutes: status === "friend" ? m(id).week : 0, todayMinutes: status === "friend" ? m(id).today : 0 }))
    .sort((a, b) => (a.status === b.status ? b.weekMinutes - a.weekMinutes : a.status === "incoming" ? -1 : b.status === "incoming" ? 1 : a.status === "friend" ? -1 : 1));

  const groupRows: GroupRow[] = groups.map((g) => ({
    id: g.id,
    name: g.name,
    inviteCode: g.inviteCode,
    weeklyGoalMinutes: g.weeklyGoalMinutes,
    role: g.ownerId === userId ? "owner" : "member",
    members: allMembers
      .filter((x) => x.groupId === g.id && people.has(x.userId))
      .map((x) => ({ ...people.get(x.userId)!, weekMinutes: m(x.userId).week, role: (x.userId === g.ownerId ? "owner" : "member") as "owner" | "member" }))
      .sort((a, b) => b.weekMinutes - a.weekMinutes),
  }));

  return { me: { ...me, friendCode: profile.friendCode, weekMinutes: m(userId).week }, friends, groups: groupRows, weekStart: from };
}

export async function addFriend(userId: string, rawCode: string) {
  const db = getServerDb();
  const code = normaliseCode(rawCode);
  const [target] = await db.select().from(s.profiles).where(eq(s.profiles.friendCode, code));
  if (!target) throw new SocialError("not-found", "social.friendCodeNotFound", 404);
  if (target.userId === userId) throw new SocialError("self", "social.self");
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(s.friendships)
    .where(eq(s.friendships.userId, userId));
  if (Number(n) >= MAX_FRIENDS) throw new SocialError("limit", "social.friendLimit", 400, { max: MAX_FRIENDS });
  const now = Date.now();
  return db.transaction(async (tx) => {
    const [theirs] = await tx
      .select()
      .from(s.friendships)
      .where(and(eq(s.friendships.userId, target.userId), eq(s.friendships.friendId, userId)));
    if (theirs) {
      // they already asked: adding them back is accepting
      await tx
        .update(s.friendships)
        .set({ status: "accepted" })
        .where(and(eq(s.friendships.userId, target.userId), eq(s.friendships.friendId, userId)));
      await tx
        .insert(s.friendships)
        .values({ userId, friendId: target.userId, status: "accepted", createdAt: now })
        .onConflictDoUpdate({ target: [s.friendships.userId, s.friendships.friendId], set: { status: "accepted" } });
      return "friend" as const;
    }
    await tx.insert(s.friendships).values({ userId, friendId: target.userId, status: "pending", createdAt: now }).onConflictDoNothing();
    return "outgoing" as const;
  });
}

export async function acceptFriend(userId: string, otherId: string) {
  const db = getServerDb();
  await db.transaction(async (tx) => {
    const [req] = await tx
      .update(s.friendships)
      .set({ status: "accepted" })
      .where(and(eq(s.friendships.userId, otherId), eq(s.friendships.friendId, userId)))
      .returning();
    if (!req) throw new SocialError("not-found", "social.inviteGone", 404);
    await tx
      .insert(s.friendships)
      .values({ userId, friendId: otherId, status: "accepted", createdAt: Date.now() })
      .onConflictDoUpdate({ target: [s.friendships.userId, s.friendships.friendId], set: { status: "accepted" } });
  });
}

/** Unfriend, decline or cancel: removes the link both ways. */
export async function removeFriend(userId: string, otherId: string) {
  const db = getServerDb();
  await db.delete(s.friendships).where(or(and(eq(s.friendships.userId, userId), eq(s.friendships.friendId, otherId)), and(eq(s.friendships.userId, otherId), eq(s.friendships.friendId, userId))));
}

async function groupCount(db: Db, userId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(s.groupMembers)
    .where(eq(s.groupMembers.userId, userId));
  return Number(n);
}

export async function createGroup(userId: string, name: string, weeklyGoalMinutes: number) {
  const db = getServerDb();
  if ((await groupCount(db, userId)) >= MAX_GROUPS) throw new SocialError("limit", "social.groupLimit", 400, { max: MAX_GROUPS });
  const id = crypto.randomUUID();
  const now = Date.now();
  await db.transaction(async (tx) => {
    await tx.insert(s.groups).values({ id, name, ownerId: userId, weeklyGoalMinutes, inviteCode: makeCode(6) });
    await tx.insert(s.groupMembers).values({ groupId: id, userId, role: "owner", joinedAt: now });
  });
  return id;
}

export async function joinGroup(userId: string, rawCode: string) {
  const db = getServerDb();
  const [g] = await db
    .select()
    .from(s.groups)
    .where(eq(s.groups.inviteCode, normaliseCode(rawCode)));
  if (!g) throw new SocialError("not-found", "social.groupCodeNotFound", 404);
  if ((await groupCount(db, userId)) >= MAX_GROUPS) throw new SocialError("limit", "social.groupLimit", 400, { max: MAX_GROUPS });
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(s.groupMembers)
    .where(eq(s.groupMembers.groupId, g.id));
  if (Number(n) >= MAX_GROUP_SIZE) throw new SocialError("full", "social.groupFull", 400, { max: MAX_GROUP_SIZE });
  await db.insert(s.groupMembers).values({ groupId: g.id, userId, role: "member", joinedAt: Date.now() }).onConflictDoNothing();
  return g.id;
}

/** Leave; the owner leaving hands the group to the longest-standing member, or deletes it if alone. */
export async function leaveGroup(userId: string, groupId: string) {
  const db = getServerDb();
  await db.transaction(async (tx) => {
    const [g] = await tx.select().from(s.groups).where(eq(s.groups.id, groupId));
    if (!g) return;
    await tx.delete(s.groupMembers).where(and(eq(s.groupMembers.groupId, groupId), eq(s.groupMembers.userId, userId)));
    if (g.ownerId !== userId) return;
    const [next] = await tx.select().from(s.groupMembers).where(eq(s.groupMembers.groupId, groupId)).orderBy(s.groupMembers.joinedAt).limit(1);
    if (!next) await tx.delete(s.groups).where(eq(s.groups.id, groupId));
    else {
      await tx.update(s.groups).set({ ownerId: next.userId }).where(eq(s.groups.id, groupId));
      await tx
        .update(s.groupMembers)
        .set({ role: "owner" })
        .where(and(eq(s.groupMembers.groupId, groupId), eq(s.groupMembers.userId, next.userId)));
    }
  });
}

export async function updateGroup(userId: string, groupId: string, patch: { name?: string; weeklyGoalMinutes?: number; newInvite?: boolean }) {
  const db = getServerDb();
  const [g] = await db.select().from(s.groups).where(eq(s.groups.id, groupId));
  if (!g) throw new SocialError("not-found", "social.groupNotFound", 404);
  if (g.ownerId !== userId) throw new SocialError("owner-only", "social.ownerOnly", 403);
  await db
    .update(s.groups)
    .set({
      ...(patch.name ? { name: patch.name } : {}),
      ...(patch.weeklyGoalMinutes !== undefined ? { weeklyGoalMinutes: patch.weeklyGoalMinutes } : {}),
      ...(patch.newInvite ? { inviteCode: makeCode(6) } : {}),
    })
    .where(eq(s.groups.id, groupId));
}
