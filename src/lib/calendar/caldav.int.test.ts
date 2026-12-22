/**
 * Against a real CalDAV server (Radicale in Docker, see docs/CALENDAR.md):
 *   CALDAV_TEST_URL=http://localhost:5232 CALDAV_TEST_USER=nook CALDAV_TEST_PASS=… pnpm test caldav
 * Skipped otherwise.
 */
import { describe, expect, it } from "vitest";
import { calDavAdapter, listCalDavCalendars, makeNookCalendar } from "./caldav";
import { examEvent, plan, taskEvent, type ExamRow, type Mapping, type TaskRow } from "./engine";

const url = process.env.CALDAV_TEST_URL;
const cfg = { serverUrl: url ?? "", username: process.env.CALDAV_TEST_USER ?? "", password: process.env.CALDAV_TEST_PASS ?? "" };

describe.skipIf(!url)("CalDAV (real server)", () => {
  it("makes a calendar, and a full two-way round trip works", async () => {
    const calendarUrl = await makeNookCalendar(cfg);
    expect(calendarUrl).toBeTruthy();
    expect((await listCalDavCalendars(cfg)).some((c) => c.url === calendarUrl)).toBe(true);
    const a = await calDavAdapter({ ...cfg, calendarUrl: calendarUrl! });

    const T = Date.UTC(2026, 11, 20, 1);
    const exams: ExamRow[] = [{ id: "e1", name: "微積分期末", at: T, updatedAt: 100, deletedAt: null }];
    const tasks: TaskRow[] = [{ id: "t1", title: "讀第三章", day: "2026-12-19", completedAt: null, updatedAt: 100, deletedAt: null }];
    const opts = { exams: true, tasks: true };

    // 1. push both up
    let maps: Mapping[] = [];
    let p = plan({ exams, tasks }, maps, await a.list(), opts);
    expect(p.create).toHaveLength(2);
    for (const c of p.create) {
      const r = await a.create(c.event);
      maps.push({ kind: c.kind, localId: c.id, remoteId: r.remoteId, etag: r.etag, localVersion: 100 });
    }
    // etags as the server has them
    const listed = await a.list();
    maps = maps.map((m) => ({ ...m, etag: listed.find((r) => r.remoteId === m.remoteId)!.etag }));
    expect(listed.map((r) => r.event.summary).sort()).toEqual(["微積分期末", "讀第三章"]);

    // 2. nothing changed → nothing to do
    p = plan({ exams, tasks }, maps, await a.list(), opts);
    expect([p.create, p.update, p.remove, p.pull, p.drop, p.adopt].every((x) => x.length === 0)).toBe(true);

    // 3. edit on the "calendar side" (as another client would): the task is ticked off and moved a day
    const tm = maps.find((m) => m.kind === "tasks")!;
    const ev = { ...taskEvent(tasks[0])!, summary: "✓ 讀第三章", start: "2026-12-20", end: "2026-12-21", lastModified: 500 };
    await a.update(tm.remoteId, tm.etag, ev);
    p = plan({ exams, tasks }, maps, await a.list(), opts);
    expect(p.pull.map((x) => x.map.localId)).toEqual(["t1"]);
    expect(p.pull[0].remote.event).toMatchObject({ summary: "✓ 讀第三章", start: "2026-12-20" });

    // 4. delete the exam on the calendar side → Nook drops it
    const em = maps.find((m) => m.kind === "exams")!;
    await a.remove(em.remoteId, "");
    p = plan({ exams, tasks }, maps, await a.list(), opts);
    expect(p.drop.map((m) => m.localId)).toEqual(["e1"]);

    // 5. an event someone adds in their calendar app comes into Nook
    await a.create({ uid: "outside-1", summary: "社團開會", allDay: false, start: T + 86_400_000, end: T + 90_000_000 });
    p = plan({ exams, tasks }, maps, await a.list(), opts);
    expect(p.adopt.map((r) => r.event.summary)).toEqual(["社團開會"]);
    void examEvent;
  });

  it("list(range) asks the server for a window: an event outside it isn't downloaded", async () => {
    const calendarUrl = await makeNookCalendar(cfg);
    const a = await calDavAdapter({ ...cfg, calendarUrl: calendarUrl! });
    const inside = Date.UTC(2027, 0, 15, 1);
    const outside = Date.UTC(2027, 5, 15, 1);
    await a.create(examEvent({ id: "in", name: "範圍內", at: inside, updatedAt: 1, deletedAt: null }));
    await a.create(examEvent({ id: "out", name: "範圍外", at: outside, updatedAt: 1, deletedAt: null }));
    const all = (await a.list()).map((r) => r.event.summary);
    expect(all).toEqual(expect.arrayContaining([expect.stringContaining("範圍內"), expect.stringContaining("範圍外")]));
    const jan = (await a.list({ from: Date.UTC(2027, 0, 1), to: Date.UTC(2027, 1, 1) })).map((r) => r.event.summary);
    expect(jan.some((x) => x.includes("範圍內"))).toBe(true);
    expect(jan.some((x) => x.includes("範圍外"))).toBe(false);
  });

  it("a month shows every week of a repeating event, and an event that began the month before", async () => {
    const calendarUrl = await makeNookCalendar(cfg);
    const put = (name: string, lines: string[]) =>
      fetch(`${calendarUrl!.replace(/\/?$/, "/")}${name}.ics`, {
        method: "PUT",
        headers: { "content-type": "text/calendar", authorization: `Basic ${btoa(`${cfg.username}:${cfg.password}`)}` },
        body: ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//test//EN", "BEGIN:VEVENT", `UID:${name}`, "DTSTAMP:20261001T000000Z", ...lines, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"),
      });
    expect((await put("weekly", ["SUMMARY:電路學", "DTSTART:20261001T010000Z", "DTEND:20261001T030000Z", "RRULE:FREQ=WEEKLY"])).ok).toBe(true);
    expect((await put("camp", ["SUMMARY:營隊", "DTSTART;VALUE=DATE:20261129", "DTEND;VALUE=DATE:20261203"])).ok).toBe(true);
    const a = await calDavAdapter({ ...cfg, calendarUrl: calendarUrl! });
    const from = Date.UTC(2026, 11, 1);
    const got = await a.list({ from, to: Date.UTC(2027, 0, 1) });
    const weekly = got.filter((r) => r.event.summary === "電路學");
    expect(weekly.map((r) => new Date(Number(r.event.start)).toISOString().slice(0, 10)).sort()).toEqual(["2026-12-03", "2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31"]);
    expect(new Set(got.map((r) => r.remoteId)).size).toBe(got.length);
    expect(got.filter((r) => r.event.summary === "營隊")).toHaveLength(1);
  });
});
