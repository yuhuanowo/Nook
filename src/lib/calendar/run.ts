import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { getAuth } from "@/lib/auth/server";
import { uuid } from "@/lib/uuid";
import { examPatch, plan, taskPatch, type ExamRow, type Mapping, type TaskRow } from "./engine";
import { CalendarAuthError, CalendarError, type Adapter } from "./adapter";
import { calDavAdapter } from "./caldav";
import { googleAdapter } from "./google";
import { open } from "./secret";
import { userLang } from "@/i18n/server";
import { errorText } from "@/i18n/errors";

type Link = typeof s.calendarLinks.$inferSelect;

export interface SyncResult {
  ok: boolean;
  /** how many changes went each way */
  pushed: number;
  pulled: number;
  error?: string;
  /** the person has to reconnect (password changed, access revoked) */
  reauth?: boolean;
}

/** A Google access token for this user (refreshed by Better Auth when it's about to expire). */
export async function googleToken(userId: string): Promise<string> {
  const db = getServerDb();
  const [acc] = await db
    .select()
    .from(s.account)
    .where(and(eq(s.account.userId, userId), eq(s.account.providerId, "google")));
  if (!acc) throw new CalendarAuthError("calendar.googleNotLinked");
  if (!acc.scope?.includes("calendar")) throw new CalendarAuthError("calendar.googleNoCalendarScope");
  // Better Auth wants its own row id here (account.id), not Google's user id (account.accountId)
  const r = await getAuth().api.getAccessToken({ body: { accountId: acc.id, userId } });
  if (!r?.accessToken) throw new CalendarAuthError("calendar.googleNoToken");
  return r.accessToken;
}

export async function adapterFor(link: Link): Promise<Adapter> {
  const c = link.config;
  // owned "0": a calendar of the person's own (not one Nook made) — Nook only touches its own entries
  if (link.provider === "google") return googleAdapter(await googleToken(link.userId), c.calendarId, c.owned === "0");
  return calDavAdapter({ serverUrl: c.serverUrl, username: c.username, password: open(c.password), calendarUrl: c.calendarUrl });
}

const bump = { serverSeq: sql`nextval('sync_seq')` };

/**
 * Sync one connected calendar both ways (see engine.ts for the rules). Rows the
 * calendar changed are written with a fresh server_seq, so every device picks
 * them up on its next /api/sync.
 */
export async function syncLink(userId: string, linkId: string, tz: string): Promise<SyncResult> {
  const db = getServerDb();
  const [link] = await db
    .select()
    .from(s.calendarLinks)
    .where(and(eq(s.calendarLinks.id, linkId), eq(s.calendarLinks.userId, userId)));
  if (!link) return { ok: false, pushed: 0, pulled: 0, error: errorText(await userLang(userId), new CalendarError("calendar.linkNotFound")) };

  let pushed = 0;
  let pulled = 0;
  try {
    const adapter = await adapterFor(link);
    const [exams, tasks, maps, remote] = await Promise.all([
      db.select().from(s.exams).where(eq(s.exams.userId, userId)),
      db.select().from(s.tasks).where(eq(s.tasks.userId, userId)),
      db.select().from(s.calendarItems).where(eq(s.calendarItems.linkId, link.id)),
      adapter.list(),
    ]);
    const p = plan({ exams: exams as ExamRow[], tasks: tasks as TaskRow[] }, maps.map((m) => ({ ...m, durationMs: m.durationMs ?? undefined })) as Mapping[], remote, {
      exams: link.syncExams,
      tasks: link.syncTasks,
      adopt: link.config.owned !== "0",
    });
    const rowVersion = (kind: string, id: string) => (kind === "exams" ? exams.find((e) => e.id === id) : tasks.find((t) => t.id === id))?.updatedAt ?? 0;

    const saveMap = (m: Mapping) =>
      db
        .insert(s.calendarItems)
        .values({ linkId: link.id, kind: m.kind, localId: m.localId, remoteId: m.remoteId, etag: m.etag, localVersion: m.localVersion, durationMs: m.durationMs ?? null })
        .onConflictDoUpdate({
          target: [s.calendarItems.linkId, s.calendarItems.kind, s.calendarItems.localId],
          set: { remoteId: m.remoteId, etag: m.etag, localVersion: m.localVersion, durationMs: m.durationMs ?? null },
        });
    const dropMap = (m: Mapping) => db.delete(s.calendarItems).where(and(eq(s.calendarItems.linkId, link.id), eq(s.calendarItems.kind, m.kind), eq(s.calendarItems.localId, m.localId)));

    // Nook → calendar
    for (const c of p.create) {
      const r = await adapter.create(c.event);
      await saveMap({
        kind: c.kind,
        localId: c.id,
        remoteId: r.remoteId,
        etag: r.etag,
        localVersion: rowVersion(c.kind, c.id),
        durationMs: c.kind === "exams" ? Number(c.event.end) - Number(c.event.start) : undefined,
      });
      pushed++;
    }
    for (const u of p.update) {
      const r = await adapter.update(u.map.remoteId, u.map.etag, u.event);
      await saveMap({ ...u.map, etag: r.etag, localVersion: rowVersion(u.map.kind, u.map.localId) });
      pushed++;
    }
    for (const m of p.remove) {
      await adapter.remove(m.remoteId, m.etag);
      await dropMap(m);
      pushed++;
    }

    // calendar → Nook
    const now = Date.now();
    for (const { map, remote: r } of p.pull) {
      if (map.kind === "exams") {
        const patch = examPatch(r.event, tz);
        await db
          .update(s.exams)
          .set({ ...patch, deletedAt: null, updatedAt: now, ...bump })
          .where(and(eq(s.exams.id, map.localId), eq(s.exams.userId, userId)));
        await saveMap({ ...map, etag: r.etag, localVersion: now, durationMs: r.event.allDay ? map.durationMs : Number(r.event.end) - Number(r.event.start) });
      } else {
        const prev = tasks.find((t) => t.id === map.localId) as TaskRow | undefined;
        await db
          .update(s.tasks)
          .set({ ...taskPatch(r.event, tz, prev), deletedAt: null, updatedAt: now, ...bump })
          .where(and(eq(s.tasks.id, map.localId), eq(s.tasks.userId, userId)));
        await saveMap({ ...map, etag: r.etag, localVersion: now });
      }
      pulled++;
    }
    for (const m of p.drop) {
      const t = m.kind === "exams" ? s.exams : s.tasks;
      await db
        .update(t)
        .set({ deletedAt: now, updatedAt: now, ...bump })
        .where(and(eq(t.id, m.localId), eq(t.userId, userId)));
      await dropMap(m);
      pulled++;
    }
    for (const r of p.adopt) {
      const id = uuid();
      if (r.event.allDay) {
        await db.insert(s.tasks).values({ id, userId, createdAt: now, updatedAt: now, deletedAt: null, ...taskPatch(r.event, tz), subjectId: null, estimate: 1, done: 0, order: now, notes: "" });
        await saveMap({ kind: "tasks", localId: id, remoteId: r.remoteId, etag: r.etag, localVersion: now });
      } else {
        await db.insert(s.exams).values({ id, userId, createdAt: now, updatedAt: now, deletedAt: null, ...examPatch(r.event, tz), subjectId: null });
        await saveMap({ kind: "exams", localId: id, remoteId: r.remoteId, etag: r.etag, localVersion: now, durationMs: Number(r.event.end) - Number(r.event.start) });
      }
      pulled++;
    }
    for (const m of p.keep) if (!m.remoteId) await dropMap(m);

    // some servers don't send an etag back on write: read them so the next sync doesn't see a "change"
    const blank = await db
      .select()
      .from(s.calendarItems)
      .where(and(eq(s.calendarItems.linkId, link.id), eq(s.calendarItems.etag, "")));
    if (blank.length) {
      const fresh = new Map((await adapter.list()).map((r) => [r.remoteId, r.etag]));
      for (const b of blank) {
        const e = fresh.get(b.remoteId);
        if (e)
          await db
            .update(s.calendarItems)
            .set({ etag: e })
            .where(and(eq(s.calendarItems.linkId, link.id), eq(s.calendarItems.kind, b.kind), eq(s.calendarItems.localId, b.localId)));
      }
    }

    await db.update(s.calendarLinks).set({ lastSyncAt: Date.now(), lastError: null }).where(eq(s.calendarLinks.id, link.id));
    return { ok: true, pushed, pulled };
  } catch (e) {
    const reauth = e instanceof CalendarAuthError;
    // the sync runs without a request: the error text is in the account's saved language
    const error = errorText(await userLang(userId), e);
    await db.update(s.calendarLinks).set({ lastError: error }).where(eq(s.calendarLinks.id, link.id));
    return { ok: false, pushed, pulled, error, reauth };
  }
}

/** Sync every calendar this user connected (one at a time; per-user lock so two tabs don't race). */
export async function syncAll(userId: string, tz: string) {
  const db = getServerDb();
  return db.transaction(async (tx) => {
    const [{ locked }] = (await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${"cal:" + userId})) as locked`)) as unknown as { locked: boolean }[];
    if (!locked) return { busy: true, results: [] as (SyncResult & { id: string })[] };
    const links = await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, userId));
    const results: (SyncResult & { id: string })[] = [];
    for (const l of links) results.push({ id: l.id, ...(await syncLink(userId, l.id, tz)) });
    return { busy: false, results };
  });
}
