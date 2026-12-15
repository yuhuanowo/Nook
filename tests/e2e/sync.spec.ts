import { expect, test, type Browser, type Page } from "@playwright/test";
import { openRoom, signUp, still } from "./helpers";

/**
 * Two browsers, one account: what you do on one shows up on the other — tasks (the synced
 * tables) and the room itself (widgets and what's in them, look, pinned notes, timer length).
 */
type N = {
  __nook: {
    db: { createTask: (i: { title: string; day: string | null }) => Promise<unknown>; getDb: () => { tasks: { toArray: () => Promise<{ title: string }[]> } } };
    widgets: { getState: () => { boards: Record<string, { ids: string[] }>; add: (p: string, i: string, s?: string) => string } };
    prefs: { getState: () => { set: (p: object) => void; clockStyle: string; playerStyle: string } };
    alarms: { getState: () => { pins: { text: string }[]; addPin?: (t: string) => void } };
  };
};
const w = (p: Page) => p.evaluate.bind(p);

async function device(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  await page.setViewportSize({ width: 1400, height: 900 });
  await openRoom(page);
  return page;
}
async function signIn(page: Page, email: string) {
  const st = await page.evaluate(
    async (email) => (await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) })).status,
    email,
  );
  expect(st).toBe(200);
  await openRoom(page);
}

test("a second device gets your tasks and your room; a fresh one never wipes it", { tag: "@smoke" }, async ({ browser }) => {
  test.setTimeout(120_000);
  const a = await device(browser);
  const email = await signUp(a, "兩台同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await openRoom(a);
  await w(a)(async () => {
    const n = window as unknown as N;
    await n.__nook.db.createTask({ title: "從A加的任務", day: null });
    n.__nook.prefs.getState().set({ clockStyle: "flip", playerStyle: "card" });
    n.__nook.widgets.getState().add("desk", "habits", "m");
  });
  await expect.poll(() => a.evaluate(async () => (await (await fetch("/api/state")).json()).state.widgets?.value), { timeout: 15_000 }).toBeTruthy();

  // device B: signs in with an untouched browser
  const b = await device(browser);
  await signIn(b!, email!);
  await expect.poll(() => b.evaluate(async () => (await (window as unknown as N).__nook.db.getDb().tasks.toArray()).map((t) => t.title)), { timeout: 15_000 }).toContain("從A加的任務");
  await expect.poll(() => b.evaluate(() => (window as unknown as N).__nook.prefs.getState().clockStyle), { timeout: 15_000 }).toBe("flip");
  expect(await b.evaluate(() => (window as unknown as N).__nook.prefs.getState().playerStyle)).toBe("card");
  expect(await b.evaluate(() => (window as unknown as N).__nook.widgets.getState().boards.desk.ids.some((k) => k.startsWith("habits")))).toBe(true);

  await b.keyboard.press("4");
  await still(b);
  await b.screenshot({ path: test.info().outputPath("device-b.png") });
  // and back: B changes the look, A follows (on its next round: coming back to the tab)
  await b.evaluate(() => (window as unknown as N).__nook.prefs.getState().set({ playerStyle: "disc" }));
  // B pushes its change a couple of seconds after the edit; A picks it up on its next round
  await expect.poll(() => b.evaluate(async () => JSON.stringify((await (await fetch("/api/state")).json()).state)), { timeout: 15_000 }).toContain("disc");
  await a.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => a.evaluate(() => (window as unknown as N).__nook.prefs.getState().playerStyle), { timeout: 15_000 }).toBe("disc");
  // A kept its own page (the page you're on is per device)
});
