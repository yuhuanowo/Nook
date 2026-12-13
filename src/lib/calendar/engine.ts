/**
 * Two-way calendar sync, decided without any I/O so it can be tested on its own.
 *
 * What goes to the calendar:
 *   - exams → timed events (start = the exam, 2 hours unless the calendar says otherwise)
 *   - tasks planned for a day → all-day events on that day ("✓ " in front once done)
 *
 * Each synced pair keeps a mapping: the calendar's id and etag, and the local
 * row's updatedAt, as they were after the last sync. Next time:
 *   changed only here      → push it to the calendar
 *   changed only there     → pull it into Nook
 *   changed on both sides  → the newer edit wins
 *   deleted on one side    → deleted on the other (unless the other side edited it since:
 *                            an edit beats a delete, so nothing is lost silently)
 *   new on the calendar    → new exam (timed) or task (all-day) in Nook
 */
import { nextDay, type CalEvent } from "./ical";

export type Kind = "exams" | "tasks";

export interface ExamRow {
  id: string;
  name: string;
  at: number;
  updatedAt: number;
  deletedAt: number | null;
}
export interface TaskRow {
  id: string;
  title: string;
  day: string | null;
  completedAt: number | null;
  updatedAt: number;
  deletedAt: number | null;
}

export interface Mapping {
  kind: Kind;
  localId: string;
  remoteId: string;
  etag: string;
  /** local updatedAt at the last sync */
  localVersion: number;
  /** a timed event's length, kept so pushing an edit doesn't reset it */
  durationMs?: number;
}

export interface RemoteItem {
  remoteId: string;
  etag: string;
  event: CalEvent;
}

const EXAM_LENGTH = 2 * 3_600_000;
const DONE = "✓ ";
// i18n: keep (written into the event on the person's calendar: stored data)
export const DESCRIPTION = "來自 窩 Nook";

export function examEvent(e: ExamRow, durationMs = EXAM_LENGTH): CalEvent {
  return { uid: `nook-exams-${e.id}`, nookId: `exams:${e.id}`, summary: e.name, description: DESCRIPTION, allDay: false, start: e.at, end: e.at + durationMs, lastModified: e.updatedAt };
}
export function taskEvent(t: TaskRow): CalEvent | null {
  if (!t.day) return null;
  return {
    uid: `nook-tasks-${t.id}`,
    nookId: `tasks:${t.id}`,
    summary: (t.completedAt ? DONE : "") + t.title,
    description: DESCRIPTION,
    allDay: true,
    start: t.day,
    end: nextDay(t.day),
    lastModified: t.updatedAt,
  };
}

/** Local day key of an instant, in the user's zone. */
function dayOf(ms: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** What a calendar event means for a Nook row. */
export function examPatch(ev: CalEvent, tz: string): Pick<ExamRow, "name" | "at"> {
  // an exam moved to an all-day slot keeps 09:00 that day in the user's zone
  const at = ev.allDay ? Date.parse(`${ev.start}T09:00:00Z`) - tzOffsetAt(tz, Date.parse(`${ev.start}T09:00:00Z`)) : Number(ev.start);
  // i18n: keep (a fallback title, saved as the exam's name)
  return { name: ev.summary.trim() || "考試", at };
}
export function taskPatch(ev: CalEvent, tz: string, prev?: TaskRow): Pick<TaskRow, "title" | "day" | "completedAt"> {
  const done = ev.summary.startsWith(DONE) || ev.summary.startsWith("✓");
  return {
    // i18n: keep (a fallback title, saved as the task's name)
    title: ev.summary.replace(/^✓\s*/, "").trim() || "任務",
    day: ev.allDay ? String(ev.start) : dayOf(Number(ev.start), tz),
    completedAt: done ? (prev?.completedAt ?? Date.now()) : null,
  };
}
function tzOffsetAt(tz: string, at: number) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
}

export interface Plan {
  /** local rows to create on the calendar */
  create: { kind: Kind; id: string; event: CalEvent }[];
  /** calendar events to overwrite from Nook */
  update: { map: Mapping; event: CalEvent }[];
  /** calendar events to delete */
  remove: Mapping[];
  /** Nook rows to update from the calendar */
  pull: { map: Mapping; remote: RemoteItem }[];
  /** Nook rows to soft-delete because the event is gone */
  drop: Mapping[];
  /** new calendar events to bring into Nook */
  adopt: RemoteItem[];
  /** mappings whose remote side is already in step (refresh etag/version only) */
  keep: Mapping[];
}

export interface Local {
  exams: ExamRow[];
  tasks: TaskRow[];
}

/**
 * `adopt`: bring the calendar's other events into Nook as exams / tasks. Only for a calendar Nook
 * owns; in the person's own calendar their events are theirs and never become Nook rows.
 */
export function plan(local: Local, maps: Mapping[], remote: RemoteItem[], opts: { exams: boolean; tasks: boolean; adopt?: boolean }): Plan {
  const p: Plan = { create: [], update: [], remove: [], pull: [], drop: [], adopt: [], keep: [] };
  const rows = new Map<string, ExamRow | TaskRow>();
  for (const e of local.exams) rows.set(`exams:${e.id}`, e);
  for (const t of local.tasks) rows.set(`tasks:${t.id}`, t);
  const remoteById = new Map(remote.map((r) => [r.remoteId, r]));
  const mappedLocal = new Set<string>();
  const mappedRemote = new Set<string>();

  const eventOf = (kind: Kind, row: ExamRow | TaskRow, map?: Mapping): CalEvent | null => {
    if (row.deletedAt != null || !opts[kind]) return null;
    return kind === "exams" ? examEvent(row as ExamRow, map?.durationMs) : taskEvent(row as TaskRow);
  };
  const updated = (r: RemoteItem) => r.event.lastModified ?? 0;

  for (const m of maps) {
    const key = `${m.kind}:${m.localId}`;
    const row = rows.get(key);
    const r = remoteById.get(m.remoteId);
    mappedLocal.add(key);
    if (r) mappedRemote.add(m.remoteId);
    const localChanged = !!row && row.updatedAt > m.localVersion;
    const remoteChanged = !!r && r.etag !== m.etag;
    const want = row ? eventOf(m.kind, row, m) : null;

    if (!r) {
      // gone from the calendar: delete here too, unless it was edited here since (then put it back)
      if (want && localChanged) p.create.push({ kind: m.kind, id: m.localId, event: want });
      else if (row && row.deletedAt == null && opts[m.kind] && want) p.drop.push(m);
      else p.keep.push({ ...m, remoteId: "" }); // nothing left on either side: mapping goes
      continue;
    }
    if (!want) {
      // deleted here, unplanned, or this kind stopped syncing: take it off the calendar —
      // unless the calendar edited it since and the row still exists (bring it back in instead)
      if (remoteChanged && row && row.deletedAt == null && opts[m.kind] && !localChanged) p.pull.push({ map: m, remote: r });
      else p.remove.push(m);
      continue;
    }
    if (localChanged && remoteChanged) {
      if (updated(r) > row!.updatedAt) p.pull.push({ map: m, remote: r });
      else p.update.push({ map: m, event: want });
    } else if (remoteChanged) p.pull.push({ map: m, remote: r });
    else if (localChanged) p.update.push({ map: m, event: want });
    else p.keep.push(m);
  }

  for (const [key, row] of rows) {
    if (mappedLocal.has(key)) continue;
    const kind = key.split(":")[0] as Kind;
    const ev = eventOf(kind, row);
    if (!ev) continue;
    // the calendar may already hold it (made by Nook on another link / before a reset)
    const existing = remote.find((r) => !mappedRemote.has(r.remoteId) && r.event.nookId === key);
    if (existing) {
      mappedRemote.add(existing.remoteId);
      p.update.push({ map: { kind, localId: row.id, remoteId: existing.remoteId, etag: existing.etag, localVersion: 0 }, event: ev });
    } else p.create.push({ kind, id: row.id, event: ev });
  }

  for (const r of remote) {
    if (mappedRemote.has(r.remoteId)) continue;
    // an event Nook made for a row that no longer exists here: leave it alone (don't resurrect)
    if (r.event.nookId || opts.adopt === false) continue;
    const kind: Kind = r.event.allDay ? "tasks" : "exams";
    if (opts[kind]) p.adopt.push(r);
  }
  return p;
}
