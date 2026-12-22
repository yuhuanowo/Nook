import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { getUser } from "@/lib/auth/session";
import { getServerDb } from "@/lib/db/server";
import * as s from "@/lib/db/schema";
import { listGoogleCalendars, listGoogleEvents } from "@/lib/calendar/google";
import { adapterFor, googleToken } from "@/lib/calendar/run";
import { requestLang } from "@/i18n/server";
import { apiMessage, errorText } from "@/i18n/errors";

export interface ShownEvent {
  id: string;
  title: string;
  allDay: boolean;
  /** all-day: "YYYY-MM-DD"; timed: epoch ms */
  start: string | number;
  end: string | number;
  calendar: string;
  color?: string;
}

/**
 * Read only: your own events from the calendars you chose to show, in a window, so the room can
 * show what's on (exams vs. the rest of your week). Nook's own entries are left out (they are the
 * exams and tasks already in Nook). Nothing here is written anywhere.
 */
export async function GET(req: Request) {
  await connection();
  const user = await getUser();
  if (!user) return Response.json({ error: apiMessage(await requestLang(), "unauthorized") }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const from = Number(q.get("from")) || Date.now() - 7 * 86_400_000;
  const to = Math.min(Number(q.get("to")) || Date.now() + 42 * 86_400_000, from + 120 * 86_400_000);
  const db = getServerDb();
  const links = await db.select().from(s.calendarLinks).where(eq(s.calendarLinks.userId, user.id));
  const out: ShownEvent[] = [];
  const errors: string[] = [];
  const lang = await requestLang();
  for (const l of links) {
    try {
      if (l.provider === "google") {
        const ids = l.config.read ? l.config.read.split("\n").filter(Boolean) : [];
        if (!ids.length) continue;
        const token = await googleToken(user.id);
        const cals = await listGoogleCalendars(token);
        for (const id of ids) {
          const cal = cals.find((c) => c.id === id);
          if (!cal) continue;
          for (const e of await listGoogleEvents(token, id, from, to))
            out.push({ ...e, id: `g:${id}:${e.id}`, calendar: cal.primary ? apiMessage(lang, "calendar.primary") : cal.name, color: cal.color });
        }
      } else {
        // CalDAV: the connected calendar's own events in the window
        const all = await (await adapterFor(l)).list({ from, to });
        for (const r of all) {
          const ev = r.event;
          if (ev.nookId) continue;
          const t0 = ev.allDay ? Date.parse(`${ev.start}T00:00`) : Number(ev.start);
          const t1 = ev.allDay ? Date.parse(`${ev.end}T00:00`) : Number(ev.end);
          // anything that touches the window, also what began before it
          if (Math.max(t0 + 1, t1) <= from || t0 >= to) continue;
          // i18n: keep (a fallback title, shown as the event's own data)
          out.push({ id: `c:${l.id}:${r.remoteId}`, title: ev.summary || "（沒有標題）", allDay: ev.allDay, start: ev.start, end: ev.end, calendar: l.label });
        }
      }
    } catch (e) {
      errors.push(`${l.label}：${errorText(lang, e)}`);
    }
  }
  const at = (e: ShownEvent) => (e.allDay ? Date.parse(`${e.start}T00:00`) : Number(e.start));
  out.sort((a, b) => at(a) - at(b));
  return Response.json({ events: out, errors });
}
