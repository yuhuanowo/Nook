import { expect, test } from "./fixtures";
import { openRoom } from "./helpers";

const sessions = (page: import("@playwright/test").Page) =>
  page.evaluate(async () => {
    const req = indexedDB.open("nook");
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    return new Promise<{ durationMs: number }[]>((r) => {
      const q = db.transaction("sessions").objectStore("sessions").getAll();
      q.onsuccess = () => r(q.result as { durationMs: number }[]);
    });
  });
type Hook = { __nook: { timer: { getState: () => { start: () => void; status: string; phase: string }; setState: (s: object) => void } } };

test("a focus with the room open in two tabs is recorded once, and both show the same timer", { tag: ["@smoke", "@webkit"] }, async ({ page, context }) => {
  await openRoom(page);
  const other = await context.newPage();
  await openRoom(other);
  // a 25-minute focus with three seconds left
  await page.evaluate(() => {
    const now = Date.now();
    (window as unknown as Hook).__nook.timer.setState({ status: "running", phase: "focus", startedAt: now - 1_497_000, runningSince: now - 1_497_000, endsAt: now + 3_000 });
  });
  const state = (p: typeof page) => p.evaluate(() => (({ status, phase }) => `${phase} ${status}`)((window as unknown as Hook).__nook.timer.getState()));
  await expect.poll(() => state(other)).toBe("focus running");
  await expect.poll(() => state(page), { timeout: 10_000 }).toBe("short running");
  await expect.poll(() => state(other)).toBe("short running");
  await expect.poll(async () => (await sessions(page)).length).toBe(1);
  // time for the other tab's tick to have written its own
  await other.waitForFunction((from) => Date.now() - from > 1_500, Date.now());
  expect(await sessions(page)).toHaveLength(1);
});

test("two windows that end a focus in the same instant still keep it once", { tag: "@webkit" }, async ({ page, context }) => {
  await openRoom(page);
  const other = await context.newPage();
  await openRoom(other);
  const now = Date.now();
  const focus = { status: "running", phase: "focus", startedAt: now - 1_500_000, runningSince: now - 1_500_000, endsAt: now + 4_000 };
  // each window reads the saved timer as it was before the other ended the phase: browsers keep a window's own copy for a moment
  for (const p of [page, other])
    await p.evaluate((f) => {
      const read = Storage.prototype.getItem;
      Storage.prototype.getItem = function (k) {
        return k === "nook-timer" ? JSON.stringify({ state: f, version: 1 }) : read.call(this, k);
      };
      (window as unknown as Hook).__nook.timer.setState(f);
    }, focus);
  const done = (p: typeof page) =>
    p.evaluate((endsAt) => {
      const timer = (window as unknown as { __nook: { timer: { setState: (s: object) => void; getState: () => { _complete: () => void } } } }).__nook.timer;
      return new Promise<void>((r) => setTimeout(() => (timer.getState()._complete(), r()), endsAt - Date.now()));
    }, focus.endsAt);
  await Promise.all([done(page), done(other)]);
  await expect.poll(async () => (await sessions(page)).length).toBeGreaterThan(0);
  await other.waitForFunction((from) => Date.now() - from > 1_000, Date.now());
  expect(await sessions(page)).toHaveLength(1);
});

test("going to another tab of the room is not leaving; going away is", async ({ page, context }) => {
  // headless pages never go out of view by themselves: say it for them
  const view = (p: typeof page, state: "hidden" | "visible") =>
    p.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await openRoom(page);
  const other = await context.newPage();
  await openRoom(other);
  await view(other, "hidden");
  // the setting, in each tab (one changed while another is open reaches it on its next load)
  for (const p of [page, other])
    await p.evaluate(() => (window as unknown as { __nook: { prefs: { getState: () => { set: (s: object) => void } } } }).__nook.prefs.getState().set({ awayPauseSec: 2 }));
  await page.evaluate(() => (window as unknown as Hook).__nook.timer.getState().start());
  const timer = (p: typeof page) =>
    p.evaluate(() => (({ status, leaves }) => ({ status, leaves }))((window as unknown as Hook).__nook.timer.getState() as unknown as { status: string; leaves: number }));
  await expect.poll(async () => (await timer(other)).status).toBe("running");

  await view(page, "hidden");
  await view(other, "visible");
  await page.waitForFunction((from) => Date.now() - from > 3_500, Date.now());
  expect(await timer(other)).toEqual({ status: "running", leaves: 0 });

  // now nobody looks at either
  await view(other, "hidden");
  await page.waitForFunction((from) => Date.now() - from > 3_500, Date.now());
  await view(other, "visible");
  await expect.poll(() => timer(other)).toEqual({ status: "paused", leaves: 1 });
});
