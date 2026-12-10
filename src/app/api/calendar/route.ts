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
import { checkCalDavUrl } from "@/lib/calendar/safe-url";
import { CalendarAuthError } from "@/lib/calendar/adapter";

const unauthorized = () => Response.json({ error: "請先登入" }, { status: 401 });
const fail = (e: unknown, status = 400) => Response.json({ error: (e as Error)?.message ?? String(e), reauth: e instanceof CalendarAuthError }, { status });

/** The connected calendars, and whether Google is possible on this deployment. */
export async function GET() {
  await connection(); // per request, never the build-time answer
  const user = await getUser();
  if (!user) return unauthorized();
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
  if (!user) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(new Error("資料格式不對"));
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
        let name = b.calendarName ?? "行事曆";
        if (calendarUrl === "new") {
          const made = await makeNookCalendar(cfg);
          if (!made) throw new Error("這個伺服器不讓我們新增行事曆，請選一個現有的。");
          calendarUrl = made;
          name = "窩 Nook";
        } else {
          // only a calendar this account actually has
          const cals = await listCalDavCalendars(cfg);
          if (!cals.some((c) => c.url === calendarUrl)) throw new Error("找不到這個行事曆");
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
        if (!target) throw new Error("這個 Google 帳號沒有可以寫入的行事曆。");
        const read = (b.read ?? [target.id]).filter((id) => cals.some((c) => c.id === id));
        const existing = (await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id))).find((l) => l.provider === "google");
        if (existing) return Response.json({ id: existing.id });
        const id = uuid();
        await db
          .insert(s.calendarLinks)
          .values({
            id,
            userId: user.id,
            provider: "google",
            label: `Google · ${target.primary ? "主要行事曆" : target.name}`,
            config: { calendarId: target.id, owned: "0", read: read.join("\n") },
            createdAt: Date.now(),
          });
        return Response.json({ id });
      }
      case "google-set": {
        const [link] = (await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id))).filter((l) => l.provider === "google");
        if (!link) throw new Error("還沒連結 Google 行事曆");
        const token = await googleToken(user.id);
        const cals = await listGoogleCalendars(token);
        const target = cals.find((c) => c.id === b.calendarId && c.writable);
        if (!target) throw new Error("不能寫入這個行事曆");
        const read = b.read.filter((id) => cals.some((c) => c.id === id));
        if (target.id !== link.config.calendarId) {
          // moving: take Nook's entries out of the old calendar first (nothing of the person's), then
          // the next sync puts them in the new one
          const old = await adapterFor(link);
          const maps = await db.select().from(s.calendarItems).where(eq(s.calendarItems.linkId, link.id));
          for (const m of maps) await old.remove(m.remoteId, m.etag).catch(() => {});
          await db.delete(s.calendarItems).where(eq(s.calendarItems.linkId, link.id));
        }
        await db
          .update(s.calendarLinks)
          .set({ label: `Google · ${target.primary ? "主要行事曆" : target.name}`, config: { calendarId: target.id, owned: "0", read: read.join("\n") } })
          .where(eq(s.calendarLinks.id, link.id));
        return Response.json({ ok: true });
      }
      case "google-delete-nook-calendar": {
        // only the calendar Nook itself made ("窩 Nook"), never one of the person's
        const token = await googleToken(user.id);
        const cal = (await listGoogleCalendars(token)).find((c) => c.id === b.calendarId);
        if (!cal || cal.name !== "窩 Nook" || cal.primary) throw new Error("只能刪除 Nook 自己建立的「窩 Nook」行事曆");
        const links = (await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id))).filter((l) => l.provider === "google" && l.config.calendarId === cal.id);
        if (links.length) throw new Error("Nook 還在寫入這個行事曆，先換一個寫入的行事曆");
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
    return fail(e);
  }
}
