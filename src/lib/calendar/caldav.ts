import { DAVClient, type DAVCalendar } from "tsdav";
import { parseICS, toICS } from "./ical";
import { CalendarAuthError, type Adapter } from "./adapter";
import type { RemoteItem } from "./engine";

export interface CalDavConfig {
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
    });
    await c.login();
    return c;
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/401|403|unauthori[sz]ed|forbidden|invalid credentials/i.test(msg)) throw new CalendarAuthError("帳號或密碼不對（iCloud 要用 App 專用密碼）。");
    throw new Error(`連不上這個行事曆伺服器：${msg}`);
  }
}

/** The calendars this account can sync to (event calendars only). */
export async function listCalDavCalendars(cfg: CalDavConfig) {
  const c = await client(cfg);
  const cals = await c.fetchCalendars();
  return cals
    .filter((x) => !x.components || x.components.includes("VEVENT"))
    .map((x) => ({ url: x.url, name: typeof x.displayName === "string" && x.displayName ? x.displayName : (x.url.split("/").filter(Boolean).pop() ?? "行事曆"), color: x.calendarColor }));
}

/** Make a "窩 Nook" calendar if the server allows it (iCloud, Radicale, Nextcloud do). */
export async function makeNookCalendar(cfg: CalDavConfig): Promise<string | null> {
  const c = await client(cfg);
  const home = c.account?.homeUrl ?? (await c.fetchCalendars())[0]?.url.replace(/[^/]+\/?$/, "");
  if (!home) return null;
  const url = `${home.endsWith("/") ? home : home + "/"}nook-${Math.random().toString(36).slice(2, 8)}/`;
  try {
    // tsdav reports a refused MKCALENDAR in the response, it doesn't throw
    const r = await c.makeCalendar({ url, props: { displayname: "窩 Nook" } as never });
    return r.every((x) => x.ok) ? url : null;
  } catch {
    return null;
  }
}

export async function calDavAdapter(cfg: CalDavConfig): Promise<Adapter> {
  if (!cfg.calendarUrl) throw new Error("還沒選要同步的行事曆");
  const c = await client(cfg);
  const calendar = { url: cfg.calendarUrl } as DAVCalendar;
  const ok = (r: Response, what: string) => {
    if (r.status === 401 || r.status === 403) throw new CalendarAuthError("行事曆拒絕了（密碼可能被撤銷）。");
    if (!r.ok && r.status !== 404) throw new Error(`${what}失敗（${r.status}）`);
  };
  return {
    async list(range) {
      // the room shows a month at a time: ask the server for that window, not every event ever
      // (an iCloud calendar can hold years); the two-way sync still reads everything
      const objs = await c.fetchCalendarObjects(range ? { calendar, timeRange: { start: new Date(range.from).toISOString(), end: new Date(range.to).toISOString() } } : { calendar });
      const out: RemoteItem[] = [];
      for (const o of objs) {
        const ev = typeof o.data === "string" ? parseICS(o.data)[0] : undefined;
        if (ev) out.push({ remoteId: o.url, etag: o.etag ?? "", event: ev });
      }
      return out;
    },
    async create(ev) {
      const filename = `${ev.uid}.ics`;
      const r = await c.createCalendarObject({ calendar, filename, iCalString: toICS(ev) });
      ok(r, "新增事件");
      return { remoteId: new URL(filename, cfg.calendarUrl!.endsWith("/") ? cfg.calendarUrl : cfg.calendarUrl + "/").href, etag: r.headers.get("etag") ?? "" };
    },
    async update(remoteId, etag, ev) {
      const r = await c.updateCalendarObject({ calendarObject: { url: remoteId, data: toICS(ev), etag: etag || undefined } });
      ok(r, "更新事件");
      return { etag: r.headers.get("etag") ?? "" };
    },
    async remove(remoteId, etag) {
      const r = await c.deleteCalendarObject({ calendarObject: { url: remoteId, etag: etag || undefined } });
      ok(r, "刪除事件");
    },
  };
}
