import { CalendarAuthError, CalendarError, type Adapter } from "./adapter";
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
  if (r.status === 401 || r.status === 403) throw new CalendarAuthError("calendar.googleRevoked");
  if (r.status === 404 || r.status === 410) return null as T;
  if (!r.ok) throw new CalendarError("calendar.googleStatus", { status: r.status });
  return r.status === 204 ? (null as T) : ((await r.json()) as T);
}

export interface GCalendar {
  id: string;
  name: string;
  primary: boolean;
  /** Nook can write here (owner / writer) */
  writable: boolean;
  color?: string;
}

/** Every calendar in the person's Google list. */
export async function listGoogleCalendars(token: string): Promise<GCalendar[]> {
  type List = { items: { id: string; summary: string; summaryOverride?: string; primary?: boolean; accessRole: string; backgroundColor?: string; hidden?: boolean }[]; nextPageToken?: string };
  const out: GCalendar[] = [];
  let page: string | undefined;
  do {
    const l = await call<List>(token, `/users/me/calendarList?maxResults=250${page ? `&pageToken=${page}` : ""}`);
    for (const c of l?.items ?? [])
      if (!c.hidden) out.push({ id: c.id, name: c.summaryOverride ?? c.summary, primary: !!c.primary, writable: c.accessRole === "owner" || c.accessRole === "writer", color: c.backgroundColor });
    page = l?.nextPageToken;
  } while (page);
  return out.sort((a, b) => Number(b.primary) - Number(a.primary));
}

/** Read-only: the person's own events in a window (Nook's own entries left out), for showing in the room. */
export async function listGoogleEvents(token: string, calendarId: string, from: number, to: number) {
  type L = { items: GEvent[]; nextPageToken?: string };
  const out: { id: string; title: string; allDay: boolean; start: string | number; end: string | number }[] = [];
  let page: string | undefined;
  do {
    const q = `timeMin=${new Date(from).toISOString()}&timeMax=${new Date(to).toISOString()}&singleEvents=true&orderBy=startTime&maxResults=250${page ? `&pageToken=${page}` : ""}`;
    const l = await call<L>(token, `/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
    for (const g of l?.items ?? []) {
      if (g.status === "cancelled" || g.extendedProperties?.private?.nookId) continue;
      const ev = fromGoogle(g);
      // i18n: keep (a fallback title, saved with the event as data)
      if (ev) out.push({ id: g.id, title: ev.summary || "（沒有標題）", allDay: ev.allDay, start: ev.start, end: ev.end });
    }
    page = l?.nextPageToken;
  } while (page);
  return out;
}

/** Delete a whole calendar (only ever the one Nook itself made). */
export async function deleteGoogleCalendar(token: string, calendarId: string) {
  await call(token, `/calendars/${encodeURIComponent(calendarId)}`, { method: "DELETE" });
}

/** Find the "窩 Nook" calendar, or make it. (The name is an identity Google matches on, not UI text.) */
export async function ensureNookCalendar(token: string): Promise<string> {
  type List = { items: { id: string; summary: string }[]; nextPageToken?: string };
  let page: string | undefined;
  do {
    const l = await call<List>(token, `/users/me/calendarList?maxResults=250${page ? `&pageToken=${page}` : ""}`);
    // i18n: keep (the calendar's name, which Nook looks up by)
    const hit = l?.items.find((c) => c.summary === "窩 Nook");
    if (hit) return hit.id;
    page = l?.nextPageToken;
  } while (page);
  // i18n: keep (the name and description Nook writes into the calendar it makes; stored data)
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
    // nook=1 marks Nook's own entries, so in someone's own calendar it only ever touches those
    ...(ev.nookId ? { extendedProperties: { private: { nookId: ev.nookId, nook: "1" } } } : {}),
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

/**
 * Sync one Google calendar. In a calendar of the person's own (`onlyNook`), Nook lists only the
 * entries it made (marked nook=1): their own events never enter the sync.
 */
export function googleAdapter(token: string, calendarId: string, onlyNook = false): Adapter {
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  const mine = onlyNook ? "&privateExtendedProperty=nook%3D1" : "";
  return {
    async list(): Promise<RemoteItem[]> {
      const out: RemoteItem[] = [];
      let page: string | undefined;
      do {
        const l = await call<{ items: GEvent[]; nextPageToken?: string }>(token, `${base}?maxResults=2500&singleEvents=true${mine}${page ? `&pageToken=${page}` : ""}`);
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
