import { CalendarAuthError, type Adapter } from "./adapter";
import type { CalEvent } from "./ical";
import type { RemoteItem } from "./engine";

export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
const API = "https://www.googleapis.com/calendar/v3";

type GEvent = {
  id: string;
  etag: string;
  status?: string;
  summary?: string;
  description?: string;
  updated?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
};

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  if (r.status === 401 || r.status === 403) throw new CalendarAuthError("Google 拒絕了（權限可能被撤銷），請重新連結。");
  if (r.status === 404 || r.status === 410) return null as T;
  if (!r.ok) throw new Error(`Google 行事曆回應 ${r.status}`);
  return r.status === 204 ? (null as T) : ((await r.json()) as T);
}

/** Find the "窩 Nook" calendar, or make it. */
export async function ensureNookCalendar(token: string): Promise<string> {
  type List = { items: { id: string; summary: string }[]; nextPageToken?: string };
  let page: string | undefined;
  do {
    const l = await call<List>(token, `/users/me/calendarList?maxResults=250${page ? `&pageToken=${page}` : ""}`);
    const hit = l?.items.find((c) => c.summary === "窩 Nook");
    if (hit) return hit.id;
    page = l?.nextPageToken;
  } while (page);
  const made = await call<{ id: string }>(token, "/calendars", { method: "POST", body: JSON.stringify({ summary: "窩 Nook", description: "窩 Nook 的考試與任務" }) });
  return made.id;
}

function toGoogle(ev: CalEvent) {
  const t = (v: string | number) => (ev.allDay ? { date: String(v) } : { dateTime: new Date(Number(v)).toISOString() });
  return {
    summary: ev.summary,
    description: ev.description,
    start: t(ev.start),
    end: t(ev.end),
    ...(ev.nookId ? { extendedProperties: { private: { nookId: ev.nookId } } } : {}),
  };
}

function fromGoogle(g: GEvent): CalEvent | null {
  if (!g.start) return null;
  const allDay = !!g.start.date;
  return {
    uid: g.id,
    summary: g.summary ?? "",
    description: g.description,
    allDay,
    start: allDay ? g.start.date! : Date.parse(g.start.dateTime!),
    end: allDay ? (g.end?.date ?? g.start.date!) : Date.parse(g.end?.dateTime ?? g.start.dateTime!),
    lastModified: g.updated ? Date.parse(g.updated) : undefined,
    nookId: g.extendedProperties?.private?.nookId,
  };
}

export function googleAdapter(token: string, calendarId: string): Adapter {
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  return {
    async list(): Promise<RemoteItem[]> {
      const out: RemoteItem[] = [];
      let page: string | undefined;
      do {
        const l = await call<{ items: GEvent[]; nextPageToken?: string }>(token, `${base}?maxResults=2500&singleEvents=true${page ? `&pageToken=${page}` : ""}`);
        for (const g of l?.items ?? []) {
          if (g.status === "cancelled") continue;
          const ev = fromGoogle(g);
          if (ev) out.push({ remoteId: g.id, etag: g.etag, event: ev });
        }
        page = l?.nextPageToken;
      } while (page);
      return out;
    },
    async create(ev) {
      const g = await call<GEvent>(token, base, { method: "POST", body: JSON.stringify(toGoogle(ev)) });
      return { remoteId: g.id, etag: g.etag };
    },
    async update(remoteId, _etag, ev) {
      const g = await call<GEvent | null>(token, `${base}/${encodeURIComponent(remoteId)}`, { method: "PUT", body: JSON.stringify(toGoogle(ev)) });
      return { etag: g?.etag ?? "" };
    },
    async remove(remoteId) {
      await call(token, `${base}/${encodeURIComponent(remoteId)}`, { method: "DELETE" });
    },
  };
}
