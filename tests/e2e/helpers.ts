import { expect, type Locator, type Page } from "./fixtures";

/**
 * Wait until every finite Web Animation / CSS transition in the document has finished (panels
 * sliding, clock fading, bubbles entering). Infinite ones (rain, the spinning record) are ignored.
 */
export async function settled(page: Page) {
  // two frames first: an animation the last action just caused starts on the next style pass, not instantly
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  // what the last action set moving has finished: the finite animations running now, not ones that start
  // later (the clock's seconds tick a new digit and a 1 s progress bar every second, so "nothing moving" never
  // came on CI); endless loops and paused ones never end, so they don't count
  const left = await page.evaluate(async () => {
    const now = document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity);
    const name = (a: Animation) => {
      const el = (a.effect as KeyframeEffect | null)?.target as Element | null;
      const what = "animationName" in a ? (a as CSSAnimation).animationName : "transitionProperty" in a ? `transition:${(a as CSSTransition).transitionProperty}` : "script";
      return `${what} on ${el?.tagName.toLowerCase() ?? "?"}.${String(el?.className ?? "").split(" ")[0]}`;
    };
    const done = Promise.all(now.map((a) => a.finished.catch(() => null))).then(() => [] as string[]);
    const late = new Promise<string[]>((r) => setTimeout(() => r(now.filter((a) => a.playState === "running").map(name)), 15_000));
    return Promise.race([done, late]);
  });
  // named on failure: a wait that never ends says what kept it waiting
  expect(left, "animations still running after 15 s").toEqual([]);
}

/**
 * `settled` plus: every element matching `selector` has kept the same box for several frames in a
 * row. For layout that moves by script (the widget grid re-packing, a drop landing) rather than by
 * a CSS transition, which `settled` cannot see.
 */
export async function still(page: Page, selector = "[data-widget], .nook-stage [role=timer]") {
  await settled(page);
  await page.waitForFunction((sel) => {
    const w = window as unknown as { __stillPrev?: number[]; __stillN?: number };
    // the centres: edit mode jiggles (rotates) widgets forever, which keeps them; half a pixel is noise
    const now = [...document.querySelectorAll(sel)].flatMap((e) => {
      const r = e.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    });
    const same = !!w.__stillPrev && w.__stillPrev.length === now.length && now.every((v, i) => Math.abs(v - w.__stillPrev![i]) < 0.5);
    w.__stillN = same ? (w.__stillN ?? 0) + 1 : 0;
    w.__stillPrev = now;
    return w.__stillN >= 6;
  }, selector);
}

/**
 * Open the room and wait until the scene and clock are in and the app's hooks are up. It does not wait for the
 * entrance animation (about a second and a half: the clock's colour, the dock rising): Playwright's own actionability
 * checks cover clicks, and a test that measures or takes a picture calls `settled` / `still` itself.
 */
export async function openRoom(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator(".nook-stage [role=timer], .nook-stage svg[role=img]").first()).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as { __nook?: unknown }).__nook);
  // the room's effects are attached (keys, timers): the stage can be on screen a moment before, and a key pressed
  // in that moment went nowhere (seen under load: "2" ignored, so the focus page's controls never came)
  await page.locator("html[data-room-ready]").waitFor({ state: "attached" });
}

/**
 * Study days = calendar days for this page (the day turns at midnight, not the room's default 04:00): for a test
 * that works out "today" or "yesterday" itself, so it doesn't fail when run between midnight and 4 a.m.
 */
export const calendarDays = (page: Page) =>
  page.addInitScript(() => {
    const k = "nook-room";
    const cur = JSON.parse(localStorage.getItem(k) || "{}");
    localStorage.setItem(k, JSON.stringify({ version: 0, ...cur, state: { ...(cur.state ?? {}), dayStartHour: 0 } }));
  });

type SyncHook = { __nook?: { sync?: { getState: () => { at: number | null; busy: boolean } } } };

/** When this page's last account sync round finished (0 before any). */
export const syncMark = (page: Page) => page.evaluate(() => (window as unknown as SyncHook).__nook?.sync?.getState().at ?? 0);

/** Wait until an account sync round has finished after `mark` (default: the first one on this page). */
export async function synced(page: Page, mark = 0) {
  await page.waitForFunction((m) => {
    const s = (window as unknown as SyncHook).__nook?.sync?.getState();
    return !!s && s.at !== null && s.at > m && !s.busy;
  }, mark);
}

/** Make a throwaway email account and sign it in (skips the test when there's no database). */
export async function signUp(page: Page, name = "測試同學") {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
  if (!status.enabled || !status.email) return null;
  const r = await page.evaluate(
    async ({ email, name }) =>
      (await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", name }) })).status,
    { email, name },
  );
  expect(r).toBe(200);
  return email;
}

/**
 * Pick a day ("YYYY-MM-DD") in a DateField (YunUI DatePicker): open it, move months until the
 * day is shown, click it. Day buttons are named like the field shows them ("12月24日 週四").
 */
export async function pickDay(page: Page, trigger: Locator, day: string) {
  await trigger.click();
  const name = await page.evaluate((day) => {
    const d = new Date(`${day}T00:00`);
    return d.toLocaleDateString("zh-TW", { year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric", month: "long", day: "numeric", weekday: "short" });
  }, day);
  const grid = page.getByRole("grid", { name: "選日期" });
  const today = await page.evaluate(() => new Date().toLocaleDateString("sv-SE"));
  for (let i = 0; i < 24; i++) {
    const b = grid.getByRole("button", { name, exact: true });
    if (await b.count()) return b.first().click();
    await page.getByRole("button", { name: day < today ? "上個月" : "下個月" }).click();
  }
  throw new Error(`no ${day} in the date picker`);
}
