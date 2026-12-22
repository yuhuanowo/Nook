import { connection } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getUser } from "@/lib/auth/session";
import { builtinProviders } from "@/lib/auth/providers";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { uuid } from "@/lib/uuid";
import { CALDAV_PRESETS, listCalDavCalendars, makeNookCalendar } from "@/lib/calendar/caldav";
import { deleteGoogleCalendar, listGoogleCalendars } from "@/lib/calendar/google";
import { adapterFor, googleToken } from "@/lib/calendar/run";
import { seal } from "@/lib/calendar/secret";
import { jsonOr } from "@/lib/http/body";
import { checkCalDavUrl } from "@/lib/net/safe-url";
import { CalendarAuthError, CalendarError } from "@/lib/calendar/adapter";
import { requestLang } from "@/i18n/server";
import { apiMessage, errorText } from "@/i18n/errors";

const unauthorized = async () => Response.json({ error: apiMessage(await requestLang(), "unauthorized") }, { status: 401 });
const fail = async (e: unknown, status = 400) => Response.json({ error: errorText(await requestLang(), e), reauth: e instanceof CalendarAuthError }, { status });

/** The connected calendars, and whether Google is possible on this deployment. */
export async function GET() {
  await connection(); // per request, never the build-time answer
  const user = await getUser();
  if (!user) return await unauthorized();
  const db = getServerDb();
  const links = await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id));
  const [g] = await db
    .select()
    .from(s.account)
    .where(and(eq(s.account.userId, user.id), eq(s.account.providerId, "google")));
  return Response.json({
    google: { configured: !!builtinProviders().google, linked: !!g, calendarScope: !!g?.scope?.includes("calendar") },
    presets: CALDAV_PRESETS,
    links: links.map((l) => ({
      id: l.id,
      provider: l.provider,
      label: l.label,
      syncExams: l.syncExams,
      syncTasks: l.syncTasks,
      lastSyncAt: l.lastSyncAt,
      lastError: l.lastError,
      // Google: where Nook writes, which calendars it shows, and whether that's a calendar Nook made
      ...(l.provider === "google" ? { calendarId: l.config.calendarId, read: l.config.read ? l.config.read.split("\n") : [], own: l.config.owned === "0" } : {}),
    })),
  });
}

const caldavCreds = { serverUrl: z.string().min(8).max(500), username: z.string().min(1).max(320), password: z.string().min(1).max(500) };
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("caldav-calendars"), ...caldavCreds }),
  z.object({ action: z.literal("caldav-connect"), ...caldavCreds, calendarUrl: z.string().max(1000), calendarName: z.string().max(200).optional() }),
  z.object({ action: z.literal("google-calendars") }),
  z.object({ action: z.literal("google-connect"), calendarId: z.string().max(400).optional(), read: z.array(z.string().max(400)).max(50).optional() }),
  z.object({ action: z.literal("google-set"), calendarId: z.string().max(400), read: z.array(z.string().max(400)).max(50) }),
  z.object({ action: z.literal("google-delete-nook-calendar"), calendarId: z.string().max(400) }),
  z.object({ action: z.literal("update"), id: z.string(), syncExams: z.boolean().optional(), syncTasks: z.boolean().optional() }),
  z.object({ action: z.literal("delete"), id: z.string() }),
]);

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return await unauthorized();
  const parsed = Body.safeParse(await jsonOr(req, null, 32 * 1024));
  if (!parsed.success) return fail(new CalendarError("invalidBody"));
  const b = parsed.data;
  const db = getServerDb();
  try {
    switch (b.action) {
      case "caldav-calendars": {
        const serverUrl = await checkCalDavUrl(b.serverUrl);
        return Response.json({ calendars: await listCalDavCalendars({ serverUrl, username: b.username, password: b.password }) });
      }
      case "caldav-connect": {
        const serverUrl = await checkCalDavUrl(b.serverUrl);
        const cfg = { serverUrl, username: b.username, password: b.password };
        let calendarUrl = b.calendarUrl;
        // i18n: keep (a saved label or calendar name, stored data)
        let name = b.calendarName ?? "行事曆";
        if (calendarUrl === "new") {
          const made = await makeNookCalendar(cfg);
          if (!made) throw new CalendarError("calendar.serverNoCreate");
          calendarUrl = made;
          // i18n: keep (a saved label or calendar name, stored data)
          name = "窩 Nook";
        } else {
          // only a calendar this account actually has
          const cals = await listCalDavCalendars(cfg);
          if (!cals.some((c) => c.url === calendarUrl)) throw new CalendarError("calendar.calendarNotFound");
        }
        const host = new URL(serverUrl).hostname.replace(/^caldav\./, "");
        const id = uuid();
        await db.insert(s.calendarLinks).values({
          id,
          userId: user.id,
          provider: "caldav",
          label: `${host.includes("icloud") ? "iCloud" : host} · ${name}`,
          // a calendar of the person's own (not the one just made): Nook leaves their events alone
          config: { serverUrl, username: b.username, password: seal(b.password), calendarUrl, owned: b.calendarUrl === "new" ? "1" : "0" },
          createdAt: Date.now(),
        });
        return Response.json({ id });
      }
      case "google-calendars": {
        return Response.json({ calendars: await listGoogleCalendars(await googleToken(user.id)) });
      }
      case "google-connect": {
        // writes into a calendar of the person's own (their main one unless they pick), reads the ones they tick
        const token = await googleToken(user.id);
        const cals = await listGoogleCalendars(token);
        const target = cals.find((c) => c.id === b.calendarId && c.writable) ?? cals.find((c) => c.primary) ?? cals.find((c) => c.writable);
        if (!target) throw new CalendarError("calendar.googleNoWritable");
        const read = (b.read ?? [target.id]).filter((id) => cals.some((c) => c.id === id));
        const existing = (await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id))).find((l) => l.provider === "google");
        if (existing) return Response.json({ id: existing.id });
        const id = uuid();
        await db.insert(s.calendarLinks).values({
          id,
          userId: user.id,
          provider: "google",
          // i18n: keep (a saved label or calendar name, stored data)
          label: `Google · ${target.primary ? "主要行事曆" : target.name}`,
          config: { calendarId: target.id, owned: "0", read: read.join("\n") },
          createdAt: Date.now(),
        });
        return Response.json({ id });
      }
      case "google-set": {
        const [link] = (await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id))).filter((l) => l.provider === "google");
        if (!link) throw new CalendarError("calendar.googleNotConnected");
        const token = await googleToken(user.id);
        const cals = await listGoogleCalendars(token);
        const target = cals.find((c) => c.id === b.calendarId && c.writable);
        if (!target) throw new CalendarError("calendar.notWritable");
        const read = b.read.filter((id) => cals.some((c) => c.id === id));
        if (target.id !== link.config.calendarId) {
          // moving: take Nook's entries out of the old calendar first (nothing of the person's), then
          // the next sync puts them in the new one
          const old = await adapterFor(link);
          const maps = await db.select().from(s.calendarItems).where(eq(s.calendarItems.linkId, link.id));
          // one that won't go stays in the old calendar (the person can delete it there); say which, don't stop the move
          for (const m of maps)
            await old.remove(m.remoteId, m.etag).catch((e) => console.warn(`[nook] calendar move: could not remove ${m.remoteId} from the old calendar:`, e instanceof Error ? e.message : e));
          await db.delete(s.calendarItems).where(eq(s.calendarItems.linkId, link.id));
        }
        await db
          .update(s.calendarLinks)
          // i18n: keep (a saved label or calendar name, stored data)
          .set({ label: `Google · ${target.primary ? "主要行事曆" : target.name}`, config: { calendarId: target.id, owned: "0", read: read.join("\n") } })
          .where(eq(s.calendarLinks.id, link.id));
        return Response.json({ ok: true });
      }
      case "google-delete-nook-calendar": {
        // only the calendar Nook itself made ("窩 Nook"), never one of the person's
        const token = await googleToken(user.id);
        const cal = (await listGoogleCalendars(token)).find((c) => c.id === b.calendarId);
        // i18n: keep (the calendar name Nook made and looks up by)
        if (!cal || cal.name !== "窩 Nook" || cal.primary) throw new CalendarError("calendar.deleteNotOwn");
        const links = (await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id))).filter((l) => l.provider === "google" && l.config.calendarId === cal.id);
        if (links.length) throw new CalendarError("calendar.deleteInUse");
        await deleteGoogleCalendar(token, cal.id);
        return Response.json({ ok: true });
      }
      case "update": {
        const set: Partial<typeof s.calendarLinks.$inferInsert> = {};
        if (b.syncExams !== undefined) set.syncExams = b.syncExams;
        if (b.syncTasks !== undefined) set.syncTasks = b.syncTasks;
        await db
          .update(s.calendarLinks)
          .set(set)
          .where(and(eq(s.calendarLinks.id, b.id), eq(s.calendarLinks.userId, user.id)));
        return Response.json({ ok: true });
      }
      case "delete": {
        // the events stay in the calendar (they're the person's now); only the link and mappings go
        await db.delete(s.calendarLinks).where(and(eq(s.calendarLinks.id, b.id), eq(s.calendarLinks.userId, user.id)));
        return Response.json({ ok: true });
      }
    }
  } catch (e) {
    return await fail(e);
  }
}
