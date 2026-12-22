import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureNookCalendar, googleAdapter } from "./google";
import { examEvent, taskEvent } from "./engine";
import { CalendarAuthError } from "./adapter";

type Call = { url: string; init: RequestInit };
function fakeFetch(routes: (c: Call) => { status?: number; body?: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const c = { url, init };
    calls.push(c);
    const r = routes(c);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status ?? 200 });
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe("Google Calendar adapter", () => {
  it("finds or makes the 窩 Nook calendar", async () => {
    let calls = fakeFetch(() => ({ body: { items: [{ id: "abc", summary: "窩 Nook" }] } }));
    expect(await ensureNookCalendar("t")).toBe("abc");
    calls = fakeFetch((c) => (c.init.method === "POST" ? { body: { id: "new1" } } : { body: { items: [] } }));
    expect(await ensureNookCalendar("t")).toBe("new1");
    expect(calls.at(-1)!.url).toMatch(/\/calendars$/);
  });

  it("sends timed and all-day events in Google's shape, with our id; reads them back", async () => {
    const calls = fakeFetch((c) =>
      c.init.method === "POST"
        ? { body: { id: "g1", etag: '"e1"' } }
        : {
            body: {
              items: [
                {
                  id: "g1",
                  etag: '"e1"',
                  summary: "期中",
                  updated: "2026-12-01T00:00:00Z",
                  start: { dateTime: "2026-12-20T01:00:00Z" },
                  end: { dateTime: "2026-12-20T03:00:00Z" },
                  extendedProperties: { private: { nookId: "exams:a" } },
                },
                { id: "g2", etag: '"e2"', status: "cancelled" },
                { id: "g3", etag: '"e3"', summary: "讀書", start: { date: "2026-12-21" }, end: { date: "2026-12-22" } },
              ],
            },
          },
    );
    const a = googleAdapter("tok", "cal@x");
    const T = Date.UTC(2026, 11, 20, 1);
    expect(await a.create(examEvent({ id: "a", name: "期中", at: T, updatedAt: 1, deletedAt: null }))).toEqual({ remoteId: "g1", etag: '"e1"' });
    const sent = JSON.parse(String(calls[0].init.body));
    expect(sent).toMatchObject({ summary: "期中", start: { dateTime: new Date(T).toISOString() }, extendedProperties: { private: { nookId: "exams:a" } } });
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    await a.create(taskEvent({ id: "b", title: "讀書", day: "2026-12-21", completedAt: null, updatedAt: 1, deletedAt: null })!);
    expect(JSON.parse(String(calls[1].init.body))).toMatchObject({ start: { date: "2026-12-21" }, end: { date: "2026-12-22" } });

    const list = await a.list();
    expect(list.map((r) => r.remoteId)).toEqual(["g1", "g3"]); // cancelled ones are skipped
    expect(list[0].event).toMatchObject({ allDay: false, start: T, nookId: "exams:a" });
    expect(list[1].event).toMatchObject({ allDay: true, start: "2026-12-21" });
  });

  it("a revoked token is a reconnect, not a crash", async () => {
    fakeFetch(() => ({ status: 401, body: {} }));
    await expect(googleAdapter("t", "c").list()).rejects.toBeInstanceOf(CalendarAuthError);
  });
});
