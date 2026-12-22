"use client";

import { syncNow } from "@/lib/db/sync-client";

interface CalendarSyncResponse {
  busy?: boolean;
  results?: { id: string; ok: boolean; pushed: number; pulled: number; error?: string; reauth?: boolean }[];
}

/** Run the calendar sync on the server, then pull whatever it changed into this device. Null: it didn't run (offline, signed out, a server error). */
export async function runCalendarSync(userId: string): Promise<CalendarSyncResponse | null> {
  const r = await fetch("/api/calendar/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  }).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => null)) as CalendarSyncResponse | null;
  if (j?.results?.some((x) => x.pulled > 0)) await syncNow(userId);
  // widgets that show your calendar's events refresh too
  window.dispatchEvent(new Event("nook:calendar-synced"));
  return j;
}
