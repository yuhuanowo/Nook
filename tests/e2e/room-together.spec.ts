import { expect, test, type Browser, type Page } from "./fixtures";
import { openRoom } from "./helpers";

/*
 * A study room with two people, no accounts: 一起開始 (one asks, the other joins, both countdowns end together),
 * a reaction from one member to the other, the campfire and the room's feed.
 */
async function person(browser: Browser, name: string, path = "/") {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-TW" });
  await ctx.addInitScript((n) => {
    const k = "nook-room";
    const cur = JSON.parse(localStorage.getItem(k) || "{}");
    if (!cur.state?.name) localStorage.setItem(k, JSON.stringify({ version: 7, ...cur, state: { ...(cur.state ?? {}), name: n } }));
  }, name);
  const page = await ctx.newPage();
  await openRoom(page, path);
  return { page, close: () => ctx.close() };
}
const panel = (p: Page) => p.locator(".nook-panel");
const timer = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem("nook-timer") || "{}").state as { status: string; phase: string; endsAt: number | null });

test("一起開始, a reaction, the campfire and the feed, between two people", { tag: "@smoke" }, async ({ browser }) => {
  const a = await person(browser, "甲同學");
  await a.page.keyboard.press("r");
  await panel(a.page)
    .getByRole("button", { name: /開一間房間/ })
    .click();
  await expect(panel(a.page).getByText(/1 人在房間/)).toBeVisible();
  const path = new URL(a.page.url()).pathname;
  expect(path).toMatch(/^\/r\/[a-z0-9]{6}$/);

  const b = await person(browser, "乙同學", path);
  await expect(panel(a.page).getByText(/2 人在房間/)).toBeVisible({ timeout: 10_000 });
  // nobody has studied yet: the fire isn't lit
  await expect(panel(a.page).getByTestId("campfire")).toHaveAttribute("data-level", "0");

  // A asks everyone to focus for 25 minutes: A's own countdown starts
  const card = panel(a.page).getByTestId("group-card");
  await card.getByRole("button", { name: "邀大家一起專注" }).click();
  await expect(card).toContainText("甲同學 邀大家一起專注 25 分鐘");
  await expect.poll(async () => (await timer(a.page)).status).toBe("running");

  // B is invited (a toast with a button, the panel closed) and joins: both countdowns end at the same moment
  const invite = b.page.getByText("甲同學 邀大家一起專注 25 分鐘");
  await expect(invite).toBeVisible({ timeout: 10_000 });
  // the toast's button takes the click (the room's layer lets clicks through to the scene; toasts must not)
  await b.page.getByRole("button", { name: "加入", exact: true }).click();
  await expect.poll(async () => (await timer(b.page)).status).toBe("running");
  const [ta, tb] = [await timer(a.page), await timer(b.page)];
  expect(tb.phase).toBe("focus");
  expect(Math.abs((ta.endsAt ?? 0) - (tb.endsAt ?? 0))).toBeLessThan(3_000);
  await expect(card).toContainText("2 人一起", { timeout: 10_000 });

  // someone who arrives while it runs is invited too (the first snapshots come before they know who they are)
  const c = await person(browser, "丙同學", path);
  await expect(c.page.getByText("甲同學 邀大家一起專注 25 分鐘")).toBeVisible({ timeout: 10_000 });
  await c.close();

  // the one who started it reloads: their countdown carries on, not cut in two and started again
  const recordedBefore = await a.page.evaluate(
    async () => await (window as unknown as { __nook: { db: { getDb: () => { sessions: { count: () => Promise<number> } } } } }).__nook.db.getDb().sessions.count(),
  );
  await a.page.reload();
  await openRoom(a.page, path);
  await a.page.waitForTimeout(2_000); // snapshots arrive; the group is still on
  expect((await timer(a.page)).endsAt).toBe(ta.endsAt);
  expect(await a.page.evaluate(async () => await (window as unknown as { __nook: { db: { getDb: () => { sessions: { count: () => Promise<number> } } } } }).__nook.db.getDb().sessions.count())).toBe(
    recordedBefore,
  );
  await a.page.keyboard.press("r");

  // B says something to A; only A hears it
  await b.page.keyboard.press("r");
  await expect(panel(b.page).getByTestId("group-card")).toContainText("你在裡面");
  await panel(b.page).getByRole("list", { name: "房間裡的人" }).locator("li", { hasText: "甲同學" }).getByRole("button", { name: "對 甲同學 說…" }).click();
  await b.page.getByRole("menuitem", { name: "加油！" }).click();
  await expect(b.page.getByText("已對 甲同學 說「加油！」")).toBeVisible();
  await expect(a.page.getByText("乙同學：加油！")).toBeVisible({ timeout: 10_000 });
  // and not twice in a row
  await panel(b.page).getByRole("list", { name: "房間裡的人" }).locator("li", { hasText: "甲同學" }).getByRole("button", { name: "對 甲同學 說…" }).click();
  await b.page.getByRole("menuitem", { name: "拍拍你" }).click();
  await expect(b.page.getByText("慢一點，等一下再送")).toBeVisible();

  // the room's feed says what happened; the fire is lit while people focus
  const feed = panel(a.page).getByTestId("room-feed");
  await expect(feed).toContainText("乙同學 進來了");
  await expect(feed).toContainText("甲同學 發起一起專注 25 分鐘");
  await expect(feed).toContainText("乙同學 開始專注");
  await expect(panel(a.page).getByTestId("campfire").locator("svg")).toHaveClass(/animate-pulse/);

  await b.close();
  await a.close();
});

test("a room comes back by itself after the server answered with an error, and a full room says so once", async ({ browser }) => {
  const a = await person(browser, "甲同學");
  await a.page.keyboard.press("r");
  await panel(a.page)
    .getByRole("button", { name: /開一間房間/ })
    .click();
  await expect(panel(a.page).getByText(/1 人在房間/)).toBeVisible();
  const path = new URL(a.page.url()).pathname;
  const code = path.split("/").pop()!;

  // B arrives while the proxy answers 502 (a restart): a browser gives an EventSource up for good on that
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-TW", serviceWorkers: "block" });
  const b = await ctx.newPage();
  let down = 0;
  let joins = 0;
  let full = true;
  await b.route(`**/api/rooms/${code}`, async (route) => {
    if (route.request().method() === "GET") return down++ === 0 ? route.fulfill({ status: 502, body: "Bad Gateway" }) : route.continue();
    if (route.request().postDataJSON()?.type !== "join") return route.continue();
    joins++;
    return full ? route.fulfill({ status: 409, json: { ok: false, error: "room-full" } }) : route.continue();
  });
  await openRoom(b, path);
  await expect(b.getByText("這間讀書房滿了", { exact: false })).toBeVisible({ timeout: 15_000 });
  expect(down).toBeGreaterThan(1);

  // the room goes on changing; each change used to send another join
  const before = joins;
  for (const key of ["開始", "暫停"]) {
    await a.page.evaluate((k) => {
      const t = (window as unknown as { __nook: { timer: { getState: () => { start: () => void; pause: () => void } } } }).__nook.timer.getState();
      if (k === "開始") t.start();
      else t.pause();
    }, key);
    await expect(
      panel(a.page)
        .getByText(key === "開始" ? /專注/ : /暫停/)
        .first(),
    ).toBeVisible();
  }
  expect(joins).toBe(before);
  // someone left: in at the next try
  full = false;
  await expect(panel(a.page).getByText(/2 人在房間/)).toBeVisible({ timeout: 40_000 });
  await ctx.close();
  await a.close();
});
