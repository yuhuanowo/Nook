import type { CalEvent } from "./ical";
import type { RemoteItem } from "./engine";

/** What the sync needs from a calendar service. */
export interface Adapter {
  /**
   * Everything in the calendar, or with `range` (epoch ms) only what overlaps it, when the
   * server can filter (CalDAV time-range); adapters that can't, ignore it.
   */
  list(range?: { from: number; to: number }): Promise<RemoteItem[]>;
  create(ev: CalEvent): Promise<{ remoteId: string; etag: string }>;
  update(remoteId: string, etag: string, ev: CalEvent): Promise<{ etag: string }>;
  remove(remoteId: string, etag: string): Promise<void>;
}

/** The service said no in a way the person can fix (wrong password, revoked access…). */
export class CalendarAuthError extends Error {}
