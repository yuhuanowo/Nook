"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { useSessionUser } from "@/lib/auth/session-client";

export interface ShownEvent {
  id: string;
  title: string;
  allDay: boolean;
  start: string | number;
  end: string | number;
  calendar: string;
  color?: string;
}

/** your own events from the calendars you chose to show (read only), shared by every widget */
const useEvents = create<{ events: ShownEvent[]; at: number }>()(() => ({ events: [], at: 0 }));
let loading = false;

async function load() {
  if (loading) return;
  loading = true;
  try {
    const now = Date.now();
    const r = await fetch(`/api/calendar/events?from=${now - 40 * 86_400_000}&to=${now + 60 * 86_400_000}`);
    if (r.ok) useEvents.setState({ events: ((await r.json()) as { events: ShownEvent[] }).events, at: Date.now() });
  } catch {
    /* offline: keep what we had */
  }
  loading = false;
}

/** The day an event starts on, as "YYYY-MM-DD" in local time. */
export const eventDay = (e: ShownEvent) => {
  if (e.allDay) return String(e.start);
  const d = new Date(Number(e.start));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Signed in with a calendar connected: your events (refreshed every 10 minutes). */
export function useCalendarEvents(): ShownEvent[] {
  const user = useSessionUser((s) => s.user);
  const events = useEvents((s) => s.events);
  useEffect(() => {
    if (!user) return;
    if (Date.now() - useEvents.getState().at > 60_000) void load();
    const id = window.setInterval(() => void load(), 10 * 60_000);
    const sync = () => void load();
    // a sync just ran (settings → 同步行事曆): pick up changes
    window.addEventListener("nook:calendar-synced", sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("nook:calendar-synced", sync);
    };
  }, [user]);
  return user ? events : [];
}
