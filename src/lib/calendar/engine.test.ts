import { describe, expect, it } from "vitest";
import { examEvent, examPatch, plan, taskEvent, taskPatch, type ExamRow, type Mapping, type RemoteItem, type TaskRow } from "./engine";
import { parseICS, toICS } from "./ical";

const exam = (id: string, at: number, updatedAt = 100, deletedAt: number | null = null): ExamRow => ({ id, name: `考試${id}`, at, updatedAt, deletedAt });
const task = (id: string, day: string | null, updatedAt = 100, extra: Partial<TaskRow> = {}): TaskRow => ({ id, title: `任務${id}`, day, completedAt: null, updatedAt, deletedAt: null, ...extra });
const remote = (remoteId: string, etag: string, ev: ReturnType<typeof examEvent> | NonNullable<ReturnType<typeof taskEvent>>): RemoteItem => ({ remoteId, etag, event: ev });
const ALL = { exams: true, tasks: true };
const T0 = Date.UTC(2026, 11, 20, 1, 0); // 09:00 in Taipei

describe("iCalendar", () => {
  it("round-trips timed and all-day events, with escaping and our id", () => {
    const e = { ...examEvent(exam("a", T0)), summary: "期末考; 微積分, 第二次\n帶計算機" };
    const back = parseICS(toICS(e))[0];
    expect(back).toMatchObject({ uid: e.uid, summary: e.summary, allDay: false, start: T0, end: T0 + 7_200_000, nookId: "exams:a" });
    const t = taskEvent(task("b", "2026-12-31"))!;
    expect(parseICS(toICS(t))[0]).toMatchObject({ allDay: true, start: "2026-12-31", end: "2027-01-01", nookId: "tasks:b" });
  });

  it("reads TZID times and folded lines from other calendars", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:x1",
      "DTSTART;TZID=Asia/Taipei:20261220T090000",
      "DTEND;TZID=Asia/Taipei:20261220T110000",
      "SUMMARY:很長的標題很長的標題很長的標題很長的標題很長的標題很長的標題很長的標題很長的標",
      " 題續行",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const [ev] = parseICS(ics);
    expect(ev.start).toBe(T0);
    expect(ev.end).toBe(T0 + 7_200_000);
    expect(ev.summary.endsWith("標題續行")).toBe(true);
  });
});

describe("mapping events back to rows", () => {
  it("a ✓ in front marks a task done; an all-day exam keeps 09:00 local", () => {
    expect(taskPatch({ ...taskEvent(task("a", "2026-12-20"))!, summary: "✓ 讀第三章" }, "Asia/Taipei")).toMatchObject({ title: "讀第三章", day: "2026-12-20" });
    expect(taskPatch({ ...taskEvent(task("a", "2026-12-20"))!, summary: "✓ 讀第三章" }, "Asia/Taipei").completedAt).not.toBeNull();
    expect(examPatch({ uid: "u", summary: "期中", allDay: true, start: "2026-12-20", end: "2026-12-21" }, "Asia/Taipei").at).toBe(T0);
  });
});

describe("two-way plan", () => {
  const map = (kind: "exams" | "tasks", id: string, remoteId: string, etag: string, localVersion = 100): Mapping => ({ kind, localId: id, remoteId, etag, localVersion });

  it("first sync: everything local goes up, unplanned tasks don't, the calendar's own events come in", () => {
    const p = plan({ exams: [exam("a", T0)], tasks: [task("b", "2026-12-21"), task("c", null)] }, [], [remote("r1", "e1", { uid: "x", summary: "社團", allDay: false, start: T0, end: T0 + 1 })], ALL);
    expect(p.create.map((c) => c.id).sort()).toEqual(["a", "b"]);
    expect(p.adopt.map((r) => r.remoteId)).toEqual(["r1"]);
  });

  it("in a calendar of your own, your events stay yours: nothing is adopted, Nook's entries still sync both ways", () => {
    const maps = [map("tasks", "b", "r2", "e2")];
    const p = plan(
      { exams: [exam("a", T0)], tasks: [task("b", "2026-12-21")] },
      maps,
      [
        remote("r1", "e1", { uid: "x", summary: "社團", allDay: false, start: T0, end: T0 + 1 }),
        remote("r9", "e9", { uid: "y", summary: "家庭聚餐", allDay: true, start: "2026-12-24", end: "2026-12-25" }),
        remote("r2", "e2-new", taskEvent(task("b", "2026-12-22"))!),
      ],
      { ...ALL, adopt: false },
    );
    expect(p.adopt).toHaveLength(0);
    expect(p.create.map((c) => c.id)).toEqual(["a"]);
    expect(p.pull.map((u) => u.map.localId)).toEqual(["b"]);
    // their events are never removed or changed either
    expect([...p.remove, ...p.update.map((u) => u.map)].map((m) => m.remoteId)).not.toContain("r1");
  });

  it("only one side changed: that side wins", () => {
    const maps = [map("exams", "a", "r1", "e1"), map("tasks", "b", "r2", "e2")];
    const p = plan(
      { exams: [exam("a", T0, 200)], tasks: [task("b", "2026-12-21", 100)] },
      maps,
      [remote("r1", "e1", examEvent(exam("a", T0))), remote("r2", "e2-new", taskEvent(task("b", "2026-12-22"))!)],
      ALL,
    );
    expect(p.update.map((u) => u.map.localId)).toEqual(["a"]);
    expect(p.pull.map((u) => u.map.localId)).toEqual(["b"]);
  });

  it("both changed: the newer edit wins", () => {
    const maps = [map("exams", "a", "r1", "e1")];
    const newerThere = plan({ exams: [exam("a", T0, 200)], tasks: [] }, maps, [remote("r1", "e9", { ...examEvent(exam("a", T0)), lastModified: 300 })], ALL);
    expect(newerThere.pull).toHaveLength(1);
    const newerHere = plan({ exams: [exam("a", T0, 400)], tasks: [] }, maps, [remote("r1", "e9", { ...examEvent(exam("a", T0)), lastModified: 300 })], ALL);
    expect(newerHere.update).toHaveLength(1);
  });

  it("deleted on one side → deleted on the other; but an edit beats a delete", () => {
    const maps = [map("exams", "a", "r1", "e1"), map("exams", "b", "r2", "e2")];
    const p = plan({ exams: [exam("a", T0, 100, 150), exam("b", T0)], tasks: [] }, maps, [remote("r1", "e1", examEvent(exam("a", T0)))], ALL);
    expect(p.remove.map((m) => m.localId)).toEqual(["a"]); // deleted here → off the calendar
    expect(p.drop.map((m) => m.localId)).toEqual(["b"]); // gone from the calendar → deleted here
    const edited = plan({ exams: [exam("b", T0, 300)], tasks: [] }, [maps[1]], [], ALL);
    expect(edited.create.map((c) => c.id)).toEqual(["b"]); // edited here after the calendar deleted it → put back
  });

  it("a task taken off its day leaves the calendar; a kind that stops syncing is removed", () => {
    const p = plan({ exams: [], tasks: [task("b", null, 200)] }, [map("tasks", "b", "r2", "e2")], [remote("r2", "e2", taskEvent(task("b", "2026-12-21"))!)], ALL);
    expect(p.remove).toHaveLength(1);
    const off = plan({ exams: [exam("a", T0)], tasks: [] }, [map("exams", "a", "r1", "e1")], [remote("r1", "e1", examEvent(exam("a", T0)))], { exams: false, tasks: true });
    expect(off.remove).toHaveLength(1);
  });

  it("re-links an event Nook already made instead of duplicating it; never resurrects deleted rows", () => {
    const p = plan({ exams: [exam("a", T0)], tasks: [] }, [], [remote("r1", "e1", examEvent(exam("a", T0))), remote("r9", "e9", examEvent(exam("gone", T0)))], ALL);
    expect(p.create).toHaveLength(0);
    expect(p.update.map((u) => u.map.remoteId)).toEqual(["r1"]);
    expect(p.adopt).toHaveLength(0);
  });
});
