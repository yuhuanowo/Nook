import { guardedFetchFor } from "@/lib/net/guarded-fetch";
import { DAVClient, type DAVCalendar } from "tsdav";
import { parseICS, toICS } from "./ical";
import { CalendarAuthError, CalendarError, type Adapter } from "./adapter";
import type { RemoteItem } from "./engine";

interface CalDavConfig {
  serverUrl: string;
  username: string;
  password: string;
  /** the calendar collection to sync (chosen when connecting) */
  calendarUrl?: string;
}

/** Well-known servers, so people only type their account. */
export const CALDAV_PRESETS = {
  icloud: { name: "iCloud", serverUrl: "https://caldav.icloud.com" },
  fastmail: { name: "Fastmail", serverUrl: "https://caldav.fastmail.com/dav/calendars" },
} as const;

async function client(cfg: CalDavConfig) {
  try {
    const c = new DAVClient({
      serverUrl: cfg.serverUrl,
      credentials: { username: cfg.username, password: cfg.password },
      authMethod: "Basic",
      defaultAccountType: "caldav",
      // every request, redirects included, goes to a checked public address
      fetch: guardedFetchFor({ what: "calendar", maxBytes: 20 * 1024 * 1024 }),
    });
    await c.login();
    return c;
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/401|403|unauthori[sz]ed|forbidden|invalid credentials/i.test(msg)) throw new CalendarAuthError("calendar.caldavAuth");
    throw new CalendarError("calendar.caldavUnreachable", { msg });
  }
}

/** The calendars this account can sync to (event calendars only). */
export async function listCalDavCalendars(cfg: CalDavConfig) {
  const c = await client(cfg);
  const cals = await c.fetchCalendars();
  return (
    cals
      .filter((x) => !x.components || x.components.includes("VEVENT"))
      // i18n: keep (a fallback calendar name; it is saved as the link's label)
      .map((x) => ({ url: x.url, name: typeof x.displayName === "string" && x.displayName ? x.displayName : (x.url.split("/").filter(Boolean).pop() ?? "行事曆"), color: x.calendarColor }))
  );
}

/** Make a "窩 Nook" calendar if the server allows it (iCloud, Radicale, Nextcloud do). */
export async function makeNookCalendar(cfg: CalDavConfig): Promise<string | null> {
  const c = await client(cfg);
  const home = c.account?.homeUrl ?? (await c.fetchCalendars())[0]?.url.replace(/[^/]+\/?$/, "");
  if (!home) return null;
  const url = `${home.endsWith("/") ? home : home + "/"}nook-${Math.random().toString(36).slice(2, 8)}/`;
  try {
    // tsdav reports a refused MKCALENDAR in the response, it doesn't throw
    // i18n: keep (the name of the calendar Nook makes, which is stored data)
    const r = await c.makeCalendar({ url, props: { displayname: "窩 Nook" } as never });
    return r.every((x) => x.ok) ? url : null;
  } catch {
    return null;
  }
}

export async function calDavAdapter(cfg: CalDavConfig): Promise<Adapter> {
  if (!cfg.calendarUrl) throw new CalendarError("calendar.noCalendarChosen");
  const c = await client(cfg);
  const calendar = { url: cfg.calendarUrl } as DAVCalendar;
  const ok = (r: Response, what: "Create" | "Update" | "Delete") => {
    if (r.status === 401 || r.status === 403) throw new CalendarAuthError("calendar.caldavRevoked");
    if (!r.ok && r.status !== 404) throw new CalendarError(`calendar.event${what}Failed`, { status: r.status });
  };
  return {
    async list(range) {
      // the room shows a month at a time: ask the server for that window, not every event ever
      // (an iCloud calendar can hold years); the two-way sync still reads everything
      const objs = await c.fetchCalendarObjects(range ? { calendar, expand: true, timeRange: { start: new Date(range.from).toISOString(), end: new Date(range.to).toISOString() } } : { calendar });
      const out: RemoteItem[] = [];
      for (const o of objs) {
        const all = typeof o.data === "string" ? parseICS(o.data) : [];
        // a window: the server writes out each time a repeating event falls in it. The whole calendar (the sync): one item per object
        if (range) {
          for (const ev of all) out.push({ remoteId: all.length > 1 ? `${o.url}#${ev.start}` : o.url, etag: o.etag ?? "", event: ev });
          continue;
        }
        const ev = all[0];
        if (ev) out.push({ remoteId: o.url, etag: o.etag ?? "", event: ev });
      }
      return out;
    },
    async create(ev) {
      const filename = `${ev.uid}.ics`;
      const r = await c.createCalendarObject({ calendar, filename, iCalString: toICS(ev) });
      ok(r, "Create");
      return { remoteId: new URL(filename, cfg.calendarUrl!.endsWith("/") ? cfg.calendarUrl : cfg.calendarUrl + "/").href, etag: r.headers.get("etag") ?? "" };
    },
    async update(remoteId, etag, ev) {
      const r = await c.updateCalendarObject({ calendarObject: { url: remoteId, data: toICS(ev), etag: etag || undefined } });
      ok(r, "Update");
      return { etag: r.headers.get("etag") ?? "" };
    },
    async remove(remoteId, etag) {
      const r = await c.deleteCalendarObject({ calendarObject: { url: remoteId, etag: etag || undefined } });
      ok(r, "Delete");
    },
  };
}
