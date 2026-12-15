import { expect, test } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

/**
 * The API under bad or odd input: signed out, malformed bodies, duplicates, a clock from the
 * future. Every answer is a clear status, never a 500.
 */
test("routes refuse the signed-out and malformed input with clear statuses", { tag: "@smoke" }, async ({ page }) => {
  await openRoom(page);
  const call = (url: string, init?: RequestInit) => page.evaluate(async ([url, init]) => (await fetch(url as string, init as RequestInit)).status, [url, init] as const);
  // signed out
  for (const url of ["/api/state", "/api/social", "/api/calendar", "/api/calendar/events", "/api/settings"]) expect([401, 503]).toContain(await call(url));
  expect([401, 503]).toContain(await call("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
  // malformed, no account needed
  expect(await call("/api/weather?lat=abc&lon=1")).toBe(400);
  expect(await call("/api/weather/forecast?lat=&lon=")).toBe(400);
  expect(await call("/api/geo/reverse?lat=91&lon=0")).toBe(400);
  expect(await call("/api/oembed?url=https://evil.example/x")).toBe(400);
  expect(await call("/api/rooms/x", { method: "POST", body: "{}" })).toBe(400);
  // the week card draws whatever numbers it's given: absurd ones are held, not "Infinity 小時"
  expect(await call("/api/week-card?days=1e999,-5,abc&streak=1e999&subjects=x~1e999")).toBe(200);
});

test("sync and room state take duplicates, broken rows and fast clocks in their stride", { tag: "@smoke" }, async ({ page }) => {
  await openRoom(page);
  const email = await signUp(page, "API 同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  const post = (url: string, body: unknown) =>
    page.evaluate(
      async ([url, body]) => {
        const r = await fetch(url as string, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [url, body] as const,
    );
  const task = (id: string, at: number, title: string) => ({
    id,
    createdAt: 1,
    updatedAt: at,
    deletedAt: null,
    title,
    subjectId: null,
    estimate: 1,
    done: 0,
    completedAt: null,
    day: null,
    order: 1,
    notes: "",
  });

  // the same id twice in one push (newest wins), plus a row missing a later field, plus a broken one
  // (ids are global, like the UUIDs the app makes: fresh ones per run, or the last run's account owns them)
  const run = Math.random().toString(36).slice(2, 8);
  const dup = `dup-${run}`;
  const old = `old-${run}`;
  const r = await post("/api/sync", { since: 0, changes: { tasks: [task(dup, 5, "舊"), task(dup, 9, "新"), { ...task(old, 3, "沒有日期"), day: undefined }, { id: "broken" }] } });
  expect(r.status).toBe(200);
  const titles = (r.json.changes.tasks as { id: string; title: string }[]).map((t) => `${t.id}:${t.title}`).sort();
  expect(titles).toEqual([`${dup}:新`, `${old}:沒有日期`]);
  // another account can't overwrite them: the row stays the first owner's
  await page.context().clearCookies();
  await signUp(page, "另一個同學");
  const other = await post("/api/sync", { since: 0, changes: { tasks: [task(dup, 99, "搶走")] } });
  expect(other.status).toBe(200);
  expect(other.json.changes.tasks ?? []).toEqual([]);
  // the whole payload wrong is still a 400, not a 500
  expect((await post("/api/sync", "not json")).status).toBe(400);
  expect((await post("/api/sync", { since: -1, changes: {} })).status).toBe(400);

  // room state: unknown keys refused; a clock years ahead is held to "now"
  expect((await post("/api/state", { changes: { nope: { at: 1, value: {} } } })).status).toBe(400);
  const far = Date.now() + 10 * 365 * 86_400_000;
  const s = await post("/api/state", { changes: { room: { at: far, value: { clockStyle: "flip" } } } });
  expect(s.status).toBe(200);
  expect(s.json.state.room.at).toBeLessThan(Date.now() + 120_000);
  // a later honest edit from another device still wins
  const later = await post("/api/state", { changes: { room: { at: Date.now() + 90_000, value: { clockStyle: "classic" } } } });
  expect(later.json.state.room.value.clockStyle).toBe("classic");

  // social and calendar: malformed actions are 400 with words
  const soc = await post("/api/social", { action: "add-friend" });
  expect(soc.status).toBe(400);
  expect(soc.json.message).toBeTruthy();
  const cal = await post("/api/calendar", { action: "caldav-connect" });
  expect(cal.status).toBe(400);
  expect(cal.json.error).toBeTruthy();
});
