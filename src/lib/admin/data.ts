import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { listRooms } from "@/lib/rooms/hub";
import { recentLogs } from "./log-buffer";
import type { Lang } from "@/i18n/lang";
import { studyText } from "@/lib/study/codes";
import { MAX_TOTAL } from "@/lib/study/extract";

/*
 * What /admin reads. Plain queries over the tables the app already has; nothing here writes
 * (actions live in actions.ts, each one audited).
 */

/** Days are counted in the site's time zone: NOOK_ADMIN_TZ (an IANA name), UTC when unset. */
export const TZ = process.env.NOOK_ADMIN_TZ || "UTC";
const DAY = 86_400_000;

/** "YYYY-MM-DD" for `ms` in TZ. */
export function dayIn(ms: number, tz = TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}
/** Midnight (as epoch ms) of the TZ day `ms` falls in. */
export function startOfDayIn(ms: number, tz = TZ) {
  const d = new Date(ms);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0) % 24;
  return ms - ((get("hour") * 60 + get("minute")) * 60 + get("second")) * 1000 - d.getMilliseconds();
}
/** The UTC day key the companion's usage table uses. */
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const num = (v: unknown) => Number(v ?? 0) || 0;

export async function overview() {
  const db = getServerDb();
  const now = Date.now();
  const today0 = startOfDayIn(now);
  const week0 = now - 7 * DAY;
  const span0 = startOfDayIn(now - 13 * DAY);

  const [[users], [activeToday], [focus], [files], [aiToday], failedJobs, newByDay, focusByDay, aiByDay] = await Promise.all([
    db.select({ total: sql<number>`count(*)`, newWeek: sql<number>`count(*) filter (where ${s.user.createdAt} >= to_timestamp(${week0 / 1000}))` }).from(s.user),
    db
      .select({ n: sql<number>`count(distinct ${s.session.userId})` })
      .from(s.session)
      .where(gte(s.session.updatedAt, new Date(today0))),
    db
      .select({
        today: sql<number>`coalesce(sum(${s.focusSessions.durationMs}) filter (where ${s.focusSessions.startedAt} >= ${today0}), 0)`,
        week: sql<number>`coalesce(sum(${s.focusSessions.durationMs}) filter (where ${s.focusSessions.startedAt} >= ${week0}), 0)`,
      })
      .from(s.focusSessions)
      .where(and(eq(s.focusSessions.phase, "focus"), sql`${s.focusSessions.deletedAt} is null`)),
    db.select({ n: sql<number>`count(*)`, bytes: sql<number>`coalesce(sum(${s.studyFiles.size}), 0)` }).from(s.studyFiles),
    db
      .select({
        turns: sql<number>`coalesce(sum(${s.agentUsage.count}), 0)`,
        nudges: sql<number>`coalesce(sum(${s.agentUsage.nudges}), 0)`,
        micros: sql<number>`coalesce(sum(${s.agentUsage.costMicros}), 0)`,
        people: sql<number>`count(*)`,
      })
      .from(s.agentUsage)
      .where(eq(s.agentUsage.day, utcDay(now))),
    db
      .select({ id: s.studyJobs.id, title: s.studyJobs.title, error: s.studyJobs.error, at: s.studyJobs.updatedAt })
      .from(s.studyJobs)
      .where(eq(s.studyJobs.status, "failed"))
      .orderBy(desc(s.studyJobs.updatedAt))
      .limit(5),
    db.execute<{ day: string; n: number }>(
      sql`select to_char(created_at at time zone 'UTC' at time zone ${TZ}, 'YYYY-MM-DD') as day, count(*)::int as n from "user" where created_at >= to_timestamp(${span0 / 1000}) group by 1`,
    ),
    db.execute<{ day: string; ms: number }>(
      sql`select to_char(to_timestamp(started_at / 1000.0) at time zone ${TZ}, 'YYYY-MM-DD') as day, sum(duration_ms)::bigint as ms from focus_sessions where phase = 'focus' and deleted_at is null and started_at >= ${span0} group by 1`,
    ),
    db.execute<{ day: string; turns: number }>(sql`select day, sum(count)::int as turns from agent_usage where day >= ${utcDay(span0)} group by 1`),
  ]);

  const rooms = listRooms();
  const days = Array.from({ length: 14 }, (_, i) => dayIn(span0 + i * DAY + DAY / 2));
  const by = <T extends { day: string }>(rows: T[], k: keyof T) => new Map(rows.map((r) => [r.day, num(r[k])]));
  const nu = by(newByDay as unknown as { day: string; n: number }[], "n");
  const fm = by(focusByDay as unknown as { day: string; ms: number }[], "ms");
  const ai = by(aiByDay as unknown as { day: string; turns: number }[], "turns");

  return {
    users: { total: num(users.total), newWeek: num(users.newWeek), activeToday: num(activeToday.n) },
    focus: { todayMin: Math.round(num(focus.today) / 60_000), weekMin: Math.round(num(focus.week) / 60_000) },
    rooms: { live: rooms.length, people: rooms.reduce((n, r) => n + r.members.length, 0) },
    files: { count: num(files.n), bytes: num(files.bytes) },
    ai: { turns: num(aiToday.turns), nudges: num(aiToday.nudges), usd: num(aiToday.micros) / 1e6, people: num(aiToday.people) },
    series: days.map((d) => ({ day: d, newUsers: nu.get(d) ?? 0, focusMin: Math.round((fm.get(d) ?? 0) / 60_000), aiTurns: ai.get(d) ?? 0 })),
    errors: recentLogs()
      .filter((l) => l.level === "error")
      .slice(0, 5),
    failedJobs: failedJobs.map((j) => ({ ...j, title: studyText("zh-TW", j.title), error: studyText("zh-TW", j.error) })),
  };
}

const SORTS = { created: "u.created_at", active: "last_active_ms", name: "lower(u.name)", email: "lower(u.email)", storage: "storage", ai: "ai_turns", rows: "synced_rows" } as const;
export type UserSort = keyof typeof SORTS;

export interface UserRow {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string | null;
  banned: boolean;
  createdAt: string;
  lastActive: string | null;
  providers: string[];
  syncedRows: number;
  storage: number;
  aiTurns: number;
  aiUsd: number;
}

export async function listUsers(q = "", sort: UserSort = "created", dir: "asc" | "desc" = "desc", limit = 200): Promise<UserRow[]> {
  const db = getServerDb();
  const like = `%${q.trim().replace(/[%_]/g, (m) => "\\" + m)}%`;
  const order = sql.raw(`${SORTS[sort] ?? SORTS.created} ${dir === "asc" ? "asc" : "desc"} nulls last`);
  const since = utcDay(Date.now() - 30 * DAY);
  const rows = await db.execute<Record<string, unknown>>(sql`
    select u.id, u.name, u.email, u.image, u.role, coalesce(u.banned, false) as banned,
      (extract(epoch from u.created_at) * 1000)::bigint as created_ms,
      (select (extract(epoch from max(updated_at)) * 1000)::bigint from session where user_id = u.id) as last_active_ms,
      coalesce((select array_agg(distinct provider_id) from account where user_id = u.id), '{}') as providers,
      ((select count(*) from tasks where user_id = u.id) + (select count(*) from exams where user_id = u.id)
        + (select count(*) from focus_sessions where user_id = u.id) + (select count(*) from subjects where user_id = u.id))::int as synced_rows,
      coalesce((select sum(size) from study_files where user_id = u.id), 0)::bigint as storage,
      coalesce((select sum(count) from agent_usage where user_id = u.id and day >= ${since}), 0)::int as ai_turns,
      coalesce((select sum(cost_micros) from agent_usage where user_id = u.id and day >= ${since}), 0)::bigint as ai_micros
    from "user" u
    where ${q.trim() ? sql`(u.name ilike ${like} or u.email ilike ${like})` : sql`true`}
    order by ${order}
    limit ${Math.min(500, limit)}`);
  return (rows as unknown as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    image: (r.image as string) ?? null,
    role: (r.role as string) ?? null,
    banned: !!r.banned,
    createdAt: new Date(num(r.created_ms)).toISOString(),
    lastActive: r.last_active_ms ? new Date(num(r.last_active_ms)).toISOString() : null,
    providers: (r.providers as string[]) ?? [],
    syncedRows: num(r.synced_rows),
    storage: num(r.storage),
    aiTurns: num(r.ai_turns),
    aiUsd: num(r.ai_micros) / 1e6,
  }));
}

export async function userDetail(id: string) {
  const db = getServerDb();
  const [u] = await db.select().from(s.user).where(eq(s.user.id, id));
  if (!u) return null;
  const since = utcDay(Date.now() - 13 * DAY);
  const [sessions, accounts, groups, usage, [files], [counts]] = await Promise.all([
    db
      .select({
        id: s.session.id,
        createdAt: s.session.createdAt,
        updatedAt: s.session.updatedAt,
        expiresAt: s.session.expiresAt,
        ip: s.session.ipAddress,
        ua: s.session.userAgent,
        impersonatedBy: s.session.impersonatedBy,
      })
      .from(s.session)
      .where(eq(s.session.userId, id))
      .orderBy(desc(s.session.updatedAt)),
    db.select({ provider: s.account.providerId, createdAt: s.account.createdAt }).from(s.account).where(eq(s.account.userId, id)),
    db
      .select({ id: s.groups.id, name: s.groups.name, role: s.groupMembers.role })
      .from(s.groupMembers)
      .innerJoin(s.groups, eq(s.groups.id, s.groupMembers.groupId))
      .where(eq(s.groupMembers.userId, id)),
    db
      .select({ day: s.agentUsage.day, turns: s.agentUsage.count, nudges: s.agentUsage.nudges, micros: s.agentUsage.costMicros })
      .from(s.agentUsage)
      .where(and(eq(s.agentUsage.userId, id), gte(s.agentUsage.day, since)))
      .orderBy(s.agentUsage.day),
    db
      .select({ n: sql<number>`count(*)`, bytes: sql<number>`coalesce(sum(${s.studyFiles.size}), 0)` })
      .from(s.studyFiles)
      .where(eq(s.studyFiles.userId, id)),
    db.execute<Record<string, number>>(sql`select
      (select count(*) from tasks where user_id = ${id})::int as tasks,
      (select count(*) from exams where user_id = ${id})::int as exams,
      (select count(*) from focus_sessions where user_id = ${id})::int as sessions,
      (select coalesce(sum(duration_ms), 0) from focus_sessions where user_id = ${id} and phase = 'focus')::bigint as focus_ms,
      (select count(*) from friendships where user_id = ${id} and status = 'accepted')::int as friends,
      (select count(*) from companion_threads where user_id = ${id})::int as threads`),
  ]);
  const c = counts as unknown as Record<string, number>;
  return {
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      image: u.image,
      role: u.role,
      banned: !!u.banned,
      banReason: u.banReason,
      banExpires: u.banExpires,
      createdAt: u.createdAt,
      emailVerified: u.emailVerified,
    },
    sessions,
    accounts,
    groups,
    usage: usage.map((r) => ({ day: r.day, turns: r.turns, nudges: r.nudges, usd: num(r.micros) / 1e6 })),
    files: { count: num(files.n), bytes: num(files.bytes) },
    counts: { tasks: num(c.tasks), exams: num(c.exams), sessions: num(c.sessions), focusMin: Math.round(num(c.focus_ms) / 60_000), friends: num(c.friends), threads: num(c.threads) },
  };
}

export async function community() {
  const db = getServerDb();
  const rooms = listRooms().map((r) => ({
    code: r.code,
    sceneId: r.sceneId,
    members: r.members.map((m) => ({ name: m.name, state: m.state })),
    timer: { phase: r.timer.phase, status: r.timer.status, endsAt: r.timer.endsAt, remainingMs: r.timer.remainingMs, round: r.timer.round },
  }));
  const groups = await db.execute<Record<string, unknown>>(sql`
    select g.id, g.name, g.weekly_goal_minutes as goal, g.invite_code as code, o.name as owner, o.email as owner_email,
      (select count(*) from group_members m where m.group_id = g.id)::int as members
    from groups g join "user" o on o.id = g.owner_id order by members desc limit 300`);
  const friends = await db.execute<Record<string, unknown>>(sql`
    select f.user_id, f.friend_id, f.status, f.created_at, a.name as a_name, a.email as a_email, b.name as b_name, b.email as b_email
    from friendships f join "user" a on a.id = f.user_id join "user" b on b.id = f.friend_id
    where f.user_id < f.friend_id or f.status = 'pending'
    order by f.created_at desc limit 300`);
  return {
    rooms,
    groups: (groups as unknown as Record<string, unknown>[]).map((g) => ({
      id: String(g.id),
      name: String(g.name),
      goal: num(g.goal),
      code: String(g.code),
      owner: String(g.owner),
      ownerEmail: String(g.owner_email),
      members: num(g.members),
    })),
    friendships: (friends as unknown as Record<string, unknown>[]).map((f) => ({
      userId: String(f.user_id),
      friendId: String(f.friend_id),
      status: String(f.status),
      createdAt: num(f.created_at),
      a: { name: String(f.a_name), email: String(f.a_email) },
      b: { name: String(f.b_name), email: String(f.b_email) },
    })),
  };
}

export async function storage(sort: "size" | "created" = "created") {
  const db = getServerDb();
  const files = await db
    .select({
      id: s.studyFiles.id,
      userId: s.studyFiles.userId,
      email: s.user.email,
      name: s.studyFiles.name,
      kind: s.studyFiles.kind,
      size: s.studyFiles.size,
      status: s.studyFiles.status,
      error: s.studyFiles.error,
      pages: s.studyFiles.pages,
      pageInfo: s.studyFiles.pageInfo,
      createdAt: s.studyFiles.createdAt,
    })
    .from(s.studyFiles)
    .innerJoin(s.user, eq(s.user.id, s.studyFiles.userId))
    .orderBy(sort === "size" ? desc(s.studyFiles.size) : desc(s.studyFiles.createdAt))
    .limit(300);
  const stuckBefore = Date.now() - 10 * 60_000;
  const jobs = await db
    .select({
      id: s.studyJobs.id,
      userId: s.studyJobs.userId,
      email: s.user.email,
      title: s.studyJobs.title,
      status: s.studyJobs.status,
      error: s.studyJobs.error,
      progress: s.studyJobs.progress,
      updatedAt: s.studyJobs.updatedAt,
    })
    .from(s.studyJobs)
    .innerJoin(s.user, eq(s.user.id, s.studyJobs.userId))
    .where(or(eq(s.studyJobs.status, "failed"), and(eq(s.studyJobs.status, "running"), sql`${s.studyJobs.updatedAt} < ${stuckBefore}`)))
    .orderBy(desc(s.studyJobs.updatedAt))
    .limit(100);
  const perUser = await db
    .select({ userId: s.studyFiles.userId, email: s.user.email, bytes: sql<number>`sum(${s.studyFiles.size})`, n: sql<number>`count(*)` })
    .from(s.studyFiles)
    .innerJoin(s.user, eq(s.user.id, s.studyFiles.userId))
    .groupBy(s.studyFiles.userId, s.user.email)
    .orderBy(desc(sql`sum(${s.studyFiles.size})`))
    .limit(10);
  const total = files.length ? (await db.select({ b: sql<number>`coalesce(sum(${s.studyFiles.size}), 0)`, n: sql<number>`count(*)` }).from(s.studyFiles))[0] : { b: 0, n: 0 };
  return {
    files: files.map((f) => ({
      ...f,
      error: studyText("zh-TW", f.error),
      engines: [...new Set((f.pageInfo ?? []).filter((p) => p.method === "ocr").map((p) => (p.engine === "local" ? "local" : "model")))],
      pageInfo: undefined,
    })),
    jobs: jobs.map((j) => ({ ...j, title: studyText("zh-TW", j.title), error: studyText("zh-TW", j.error) })),
    perUser: perUser.map((u) => ({ ...u, bytes: num(u.bytes), n: num(u.n), limit: MAX_TOTAL })),
    total: { bytes: num(total.b), count: num(total.n), perUserLimit: MAX_TOTAL },
  };
}

export async function system(lang: Lang = "zh-TW") {
  const db = getServerDb();
  const t0 = Date.now();
  let dbOk = true;
  let dbError: string | null = null;
  let applied = 0;
  let lastApplied: number | null = null;
  try {
    const r = await db.execute<{ n: number; last: number }>(sql`select count(*)::int as n, max(created_at)::bigint as last from drizzle.__drizzle_migrations`);
    const row = (r as unknown as { n: number; last: number }[])[0];
    applied = num(row?.n);
    lastApplied = row?.last ? num(row.last) : null;
  } catch (e) {
    dbOk = false;
    dbError = e instanceof Error ? e.message : String(e);
  }
  const dbMs = Date.now() - t0;
  let shipped: string[] = [];
  try {
    const j = JSON.parse(await readFile(path.join(process.cwd(), "drizzle/meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
    shipped = j.entries.map((e) => e.tag);
  } catch {
    /* not shipped beside the server */
  }

  let gateway: {
    ok: boolean;
    base: string;
    roles: { role: string; model: string | null; label: string | null; source: string; hint?: string; fallback?: string }[];
    error?: string;
    /** the roles are still being probed (a cold server): the page says so instead of waiting */
    checking?: boolean;
  } = {
    ok: false,
    base: (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, ""),
    roles: [],
  };
  try {
    const { modelRoles, localizeRoles } = await import("@/lib/agent/roles");
    // a slow or paused gateway must not hold the whole page: wait 5 s, then say it's still being checked
    const probed = await Promise.race([modelRoles(), new Promise<null>((r) => setTimeout(() => r(null), 5000))]);
    if (!probed) throw Object.assign(new Error("checking"), { checking: true });
    const roles = localizeRoles(probed, lang);
    gateway = {
      ...gateway,
      ok: roles.some((r) => r.role === "chat" && r.model),
      roles: roles.map((r) => ({ role: r.role, model: r.model, label: r.label, source: r.source, hint: r.hint, fallback: r.fallback })),
    };
  } catch (e) {
    if ((e as { checking?: boolean }).checking) gateway.checking = true;
    else gateway.error = e instanceof Error ? e.message : String(e);
  }

  const calendar = await db
    .select({
      provider: s.calendarLinks.provider,
      n: sql<number>`count(*)`,
      failing: sql<number>`count(*) filter (where ${s.calendarLinks.lastError} is not null)`,
      lastSync: sql<number>`max(${s.calendarLinks.lastSyncAt})`,
    })
    .from(s.calendarLinks)
    .groupBy(s.calendarLinks.provider);
  const calendarErrors = await db
    .select({ id: s.calendarLinks.id, label: s.calendarLinks.label, provider: s.calendarLinks.provider, error: s.calendarLinks.lastError, lastSync: s.calendarLinks.lastSyncAt, email: s.user.email })
    .from(s.calendarLinks)
    .innerJoin(s.user, eq(s.user.id, s.calendarLinks.userId))
    .where(sql`${s.calendarLinks.lastError} is not null`)
    .limit(20);
  const jobs = await db
    .select({ status: s.studyJobs.status, n: sql<number>`count(*)` })
    .from(s.studyJobs)
    .where(or(eq(s.studyJobs.status, "running"), gte(s.studyJobs.updatedAt, Date.now() - DAY)))
    .groupBy(s.studyJobs.status);
  const running = await db
    .select({ id: s.studyJobs.id, title: s.studyJobs.title, kind: s.studyJobs.kind, progress: s.studyJobs.progress, updatedAt: s.studyJobs.updatedAt, email: s.user.email })
    .from(s.studyJobs)
    .innerJoin(s.user, eq(s.user.id, s.studyJobs.userId))
    .where(inArray(s.studyJobs.status, ["running"]))
    .orderBy(desc(s.studyJobs.updatedAt))
    .limit(20);

  return {
    build: { sha: process.env.NOOK_BUILD_SHA || null, time: process.env.NOOK_BUILD_TIME || null, node: process.version, uptimeS: Math.round(process.uptime()), env: process.env.NODE_ENV },
    db: { ok: dbOk, error: dbError, ms: dbMs, applied, shipped: shipped.length, lastShipped: shipped.at(-1) ?? null, lastApplied },
    gateway,
    calendar: { byProvider: calendar.map((c) => ({ provider: c.provider, n: num(c.n), failing: num(c.failing), lastSync: c.lastSync ? num(c.lastSync) : null })), errors: calendarErrors },
    jobs: { counts: Object.fromEntries(jobs.map((j) => [j.status, num(j.n)])), running: running.map((j) => ({ ...j, title: studyText("zh-TW", j.title) })) },
    logs: recentLogs().slice(0, 100),
  };
}
