"use client";

import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { useLiveQuery } from "dexie-react-hooks";
import { useSessionUser } from "@/lib/auth/session-client";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { addDays } from "@/features/stats/aggregate";
import { readCache, writeCache } from "@/lib/cache";

interface ShownEvent {
  id: string;
  title: string;
  allDay: boolean;
  start: string | number;
  end: string | number;
  calendar: string;
  color?: string;
}

/**
 * Your own events from the calendars you chose to show (read only), loaded a month
 * at a time as you look at it, and shared by every widget. Months are refreshed
 * after 10 minutes or when a calendar sync ran. The months last seen are remembered, so
 * the calendar and agenda open with your events instead of filling in a moment later.
 */
type ByMonth = Record<string, { at: number; events: ShownEvent[] }>;
const useEvents = create<{ byMonth: ByMonth }>()(() => ({ byMonth: (typeof window === "undefined" ? undefined : readCache<ByMonth>("calendar.events")) ?? {} }));
const loading = new Set<string>();
if (typeof window !== "undefined") window.addEventListener("nook:account-changed", () => useEvents.setState({ byMonth: {} }));

async function loadMonth(month: string, force = false) {
  const have = useEvents.getState().byMonth[month];
  if (loading.has(month) || (!force && have && Date.now() - have.at < 10 * 60_000)) return;
  loading.add(month);
  try {
    const [y, m] = month.split("-").map(Number);
    const from = new Date(y, m - 1, 1).getTime();
    const to = new Date(y, m, 1).getTime();
    const r = await fetch(`/api/calendar/events?from=${from}&to=${to}`);
    if (r.ok) {
      const events = ((await r.json()) as { events: ShownEvent[] }).events;
      useEvents.setState((s) => ({ byMonth: { ...s.byMonth, [month]: { at: Date.now(), events } } }));
      // keep the months around now (a year back to a year ahead), not every month ever looked at
      const near = (m: string) => Math.abs(Date.parse(`${m}-01`) - Date.now()) < 400 * 86_400_000;
      writeCache("calendar.events", Object.fromEntries(Object.entries(useEvents.getState().byMonth).filter(([m]) => near(m))));
    }
  } catch {
    /* offline: keep what we had */
  } finally {
    loading.delete(month);
  }
}

/** Every day an event is on ("YYYY-MM-DD", local). An all-day event's end is the day after its last. */
export function eventDays(e: Pick<ShownEvent, "allDay" | "start" | "end">): string[] {
  const first = e.allDay ? String(e.start) : dayKey(Number(e.start));
  // ending at midnight isn't on the day that begins there
  const last = e.allDay ? addDays(String(e.end), -1) : dayKey(Math.max(Number(e.start), Number(e.end) - 1));
  const days = [first];
  while (days[days.length - 1] < last && days.length < 62) days.push(addDays(days[days.length - 1], 1));
  return days;
}

/**
 * Signed in with a calendar connected: your events in the given months (by default
 * this month and the next, enough for "what's next").
 */
function useCalendarEvents(months?: string[]): ShownEvent[] {
  const user = useSessionUser((s) => s.user);
  const byMonth = useEvents((s) => s.byMonth);
  const now = new Date();
  const thisMonth = dayKey(now.getTime()).slice(0, 7);
  const nextMonth = dayKey(new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()).slice(0, 7);
  const wanted = (months ?? [thisMonth, nextMonth]).join(",");
  useEffect(() => {
    if (!user) return;
    const list = wanted.split(",");
    for (const m of list) void loadMonth(m);
    const id = window.setInterval(() => list.forEach((m) => void loadMonth(m)), 10 * 60_000);
    // a sync just ran (settings → 同步行事曆): pick up changes
    const sync = () => list.forEach((m) => void loadMonth(m, true));
    window.addEventListener("nook:calendar-synced", sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("nook:calendar-synced", sync);
    };
  }, [user, wanted]);
  return useMemo(() => (user ? unique(wanted.split(",").flatMap((m) => byMonth[m]?.events ?? [])) : []), [user, wanted, byMonth]);
}

/** An event over the turn of a month comes with both months. */
const unique = (events: ShownEvent[]) => [...new Map(events.map((e) => [e.id, e])).values()];

/** One thing on a day: an exam, a planned task, or one of your calendar's events. */
export interface AgendaItem {
  key: string;
  kind: "exam" | "task" | "event";
  day: string;
  /** "HH:MM", or "" for all day */
  time: string;
  title: string;
  color: string;
  done?: boolean;
  calendar?: string;
}

/**
 * Everything on the calendar, by day: Nook's exams and planned tasks (from this device) and
 * your calendar's events for the months asked for. Colours: exams in the accent, tasks
 * neutral, events in their calendar's colour.
 */
export function useAgenda(months?: string[]): Map<string, AgendaItem[]> {
  const exams = useLiveQuery(() => getDb().exams.toArray(), []);
  const tasks = useLiveQuery(() => getDb().tasks.toArray(), []);
  const events = useCalendarEvents(months);
  return useMemo(() => {
    const by = new Map<string, AgendaItem[]>();
    const add = (x: AgendaItem) => {
      const l = by.get(x.day) ?? [];
      l.push(x);
      by.set(x.day, l);
    };
    for (const e of exams ?? [])
      if (!e.deletedAt) add({ key: `e${e.id}`, kind: "exam", day: dayKey(e.at), time: new Date(e.at).toTimeString().slice(0, 5), title: e.name, color: "var(--accent-solid-strong)" });
    for (const t of tasks ?? []) if (!t.deletedAt && t.day) add({ key: `t${t.id}`, kind: "task", day: t.day, time: "", title: t.title, color: "var(--muted-foreground)", done: !!t.completedAt });
    for (const ev of events)
      for (const [i, day] of eventDays(ev).entries())
        add({
          key: i ? `${ev.id}+${i}` : ev.id,
          kind: "event",
          day,
          // the days after the first carry no start time
          time: ev.allDay || i > 0 ? "" : new Date(Number(ev.start)).toTimeString().slice(0, 5),
          title: ev.title,
          color: ev.color ?? "var(--info-solid-strong)",
          calendar: ev.calendar,
        });
    // all-day first, then by time; exams before tasks before events at the same time
    const order = { exam: 0, event: 1, task: 2 };
    for (const l of by.values()) l.sort((a, b) => (a.time || "").localeCompare(b.time || "") || order[a.kind] - order[b.kind]);
    return by;
  }, [exams, tasks, events]);
}
