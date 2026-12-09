import { expect, test, type Page } from "@playwright/test";
import { openRoom } from "./helpers";

const seedTimer = () =>
  localStorage.setItem(
    "nook-timer",
    JSON.stringify({ state: { phase: "focus", minutes: { focus: 25, short: 5, long: 15 }, roundsBeforeLong: 4, round: 0, status: "idle", endsAt: null, remainingMs: 25 * 60000, startedAt: null, elapsedBeforePauseMs: 0, runningSince: null, autoStartBreaks: true, autoStartFocus: false }, version: 1 }),
  );
/** the grid tests: clock, today and task set to 每個模式, so they float on 氛圍's grid */
const seedWidgets = () =>
  !sessionStorage.getItem("seeded-widgets") &&
  sessionStorage.setItem("seeded-widgets", "1") === undefined &&
  localStorage.setItem("nook-widgets", JSON.stringify({ state: { show: { clock: "always", today: "always", task: "always", weather: "off" }, size: {}, opts: {}, order: [], pos: {} }, version: 3 }));
const timer = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nook-timer") || "{}").state);

async function inView(page: Page, sel: string) {
  const b = (await page.locator(sel).boundingBox())!;
  const vw = page.viewportSize()!;
  return b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width && b.y + b.height <= vw.height;
}

test.describe("widgets", () => {
  test("每個模式 widgets float on 氛圍; they stay put beside an open panel and when idle", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    for (const id of ["clock", "today", "task"]) await expect(page.locator(`[data-widget=${id}]`)).toBeVisible();
    await expect(page.locator("[data-widget=exam]")).toHaveCount(0);
    await page.getByRole("button", { name: "音樂" }).first().click();
    await page.waitForTimeout(600);
    expect(await inView(page, "[data-widget=clock]")).toBe(true);
    await page.keyboard.press("Escape");
    // idle quiets the room but the widgets stay readable
    await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
    await page.waitForTimeout(800);
    const op = await page.locator("[data-widget=clock]").evaluate((e) => Number(getComputedStyle(e).opacity));
    expect(op).toBeGreaterThan(0.5);
  });

  test("drag snaps to the grid, pushes others aside, is remembered, double-click puts it back", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    const card = page.locator("[data-widget=clock]");
    // the grid: 152px cells, 16px gaps, right-aligned 40px from the edge, top at 88px
    const vw = page.viewportSize()!.width;
    const cols = Math.floor((vw - 80 + 16) / 168);
    const x0 = vw - 40 - (cols * 168 - 16);
    const onGrid = async (sel: string) => {
      const b = (await page.locator(sel).boundingBox())!;
      return Math.abs(((b.x - x0) / 168) % 1) < 0.02 && Math.abs(((b.y - 88) / 168) % 1) < 0.02;
    };
    const b = (await card.boundingBox())!;
    await page.mouse.move(b.x + 30, b.y + 14);
    await page.mouse.down();
    await page.mouse.move(420, 330, { steps: 10 });
    // the grid shows while dragging
    await expect(page.locator(".nook-gridguide")).toBeVisible();
    await page.mouse.up();
    await expect(page.locator(".nook-gridguide")).toHaveCount(0);
    await page.waitForTimeout(700);
    expect(await onGrid("[data-widget=clock]")).toBe(true);
    const moved = (await card.boundingBox())!;
    expect(Math.abs(moved.x - 390)).toBeLessThan(90);
    await page.reload();
    await expect(card).toBeVisible();
    await page.waitForTimeout(600);
    expect(Math.abs((await card.boundingBox())!.x - moved.x)).toBeLessThan(2);

    // dropped on another widget: no overlap, the other one makes room
    const t = (await page.locator("[data-widget=today]").boundingBox())!;
    const c = (await card.boundingBox())!;
    await page.mouse.move(c.x + 30, c.y + 14);
    await page.mouse.down();
    await page.mouse.move(t.x + 30, t.y + 14, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    const boxes = await Promise.all(["clock", "today", "task"].map(async (id) => (await page.locator(`[data-widget=${id}]`).boundingBox())!));
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const A = boxes[i], B = boxes[j];
        expect(A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height).toBe(false);
      }
    for (const id of ["clock", "today", "task"]) expect(await onGrid(`[data-widget=${id}]`)).toBe(true);

    // past the edge it lands on the last cell, fully on screen
    const d = (await card.boundingBox())!;
    await page.mouse.move(d.x + 30, d.y + 14);
    await page.mouse.down();
    await page.mouse.move(5000, 5000, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    expect(await inView(page, "[data-widget=clock]")).toBe(true);

    await card.locator("p").nth(1).dblclick();
    await page.waitForTimeout(700);
    expect(await inView(page, "[data-widget=clock]")).toBe(true);
    expect(await onGrid("[data-widget=clock]")).toBe(true);
  });

  test("move with the keyboard, one cell per arrow", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    const card = page.locator("[data-widget=today]");
    const before = (await card.boundingBox())!;
    await page.getByRole("button", { name: "移動「今天」" }).focus();
    const key = async (k: string) => {
      await page.keyboard.press(k);
      await page.waitForTimeout(60);
    };
    await key("Space");
    for (let i = 0; i < 2; i++) await key("ArrowLeft");
    await key("ArrowDown");
    await key("Space");
    await page.waitForTimeout(700);
    const after = (await card.boundingBox())!;
    expect(Math.round(before.x - after.x)).toBe(336);
    expect(Math.round(after.y - before.y)).toBe(168);
  });

  test("the clock widget's button says what it does", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    const card = page.locator("[data-widget=clock]");
    await card.getByRole("button", { name: "開始專注" }).click();
    expect((await timer(page)).status).toBe("running");
    await card.getByRole("button", { name: "跳過這段" }).click();
    await expect(card.getByText("接下來短休息")).toBeVisible();
    await card.getByRole("button", { name: "開始短休息" }).click();
    await card.getByRole("button", { name: "暫停" }).click();
    await expect(card.getByRole("button", { name: "繼續短休息" })).toBeVisible();
  });

  test("right-click: show it in every mode, and its own options (clock seconds, today's goal)", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    const clock = page.locator("[data-widget=clock]");
    let b = (await clock.boundingBox())!;
    await page.mouse.click(b.x + 80, b.y + 60, { button: "right" });
    await page.getByRole("menuitem", { name: "秒數" }).hover();
    await page.getByRole("menuitemradio", { name: "開" }).click();
    await expect(clock.getByText(/\d{1,2}:\d{2}:\d{2}/)).toBeVisible();

    b = (await clock.boundingBox())!;
    await page.mouse.click(b.x + 80, b.y + 60, { button: "right" });
    await page.getByRole("menuitem", { name: "顯示在" }).hover();
    await page.getByRole("menuitemradio", { name: "只在時鐘" }).click();
    await expect(clock).toHaveCount(0); // gone from 氛圍
    await page.keyboard.press("1");
    // 時鐘's own clock widget never joins the home stack (the big clock is right there)
    await expect(page.locator("[data-stack][data-widget=clock]")).toHaveCount(0);

    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    const today = page.locator("[data-widget=today]:not([data-stack])");
    const t = (await today.boundingBox())!;
    await page.mouse.click(t.x + 60, t.y + 60, { button: "right" });
    await page.getByRole("menuitem", { name: "每日目標" }).hover();
    await page.getByRole("menuitemradio", { name: "120 分" }).click();
    await expect(today.getByRole("progressbar", { name: "每日目標" })).toBeVisible();
  });

  test("gallery: pick from the list (searchable), add a size, it goes on the grid", async ({ page }) => {
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.keyboard.press("w");
    const gallery = page.locator(".nook-gallery");
    await gallery.getByRole("button", { name: "天氣", exact: true }).click();
    await gallery.getByRole("button", { name: "加入「天氣」（小）" }).click();
    await expect(page.locator("[data-widget=weather]")).toBeVisible();
    // search narrows the list
    await gallery.getByRole("textbox", { name: "搜尋小工具" }).fill("月");
    await expect(gallery.getByRole("button", { name: "天氣", exact: true })).toHaveCount(0);
    await gallery.getByRole("button", { name: "月曆", exact: true }).click();
    await gallery.getByRole("button", { name: "加入「月曆」（小）" }).click();
    await expect(page.locator("[data-widget=calendar]")).toContainText(String(new Date().getDate()));
  });

  test("edit mode: long-press, gallery adds, badge removes, right-click resizes; no console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    const today = page.locator("[data-widget=today]:not([data-stack])");
    const b = (await today.boundingBox())!;
    await page.mouse.move(b.x + 60, b.y + 60);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await expect(page.locator(".nook-widgets[data-editing]")).toBeVisible();
    await expect(page.getByRole("button", { name: "完成" })).toBeVisible();

    // add 考試倒數 from the gallery
    const gallery = page.locator(".nook-gallery");
    await gallery.getByRole("button", { name: "考試倒數", exact: true }).click();
    await page.getByRole("button", { name: "加入「考試倒數」（小）" }).click();
    await expect(page.locator("[data-widget=exam]")).toBeVisible();
    // remove 今天 with its badge (it pops out)
    // (the badge wiggles with its widget, so it never "settles" for Playwright)
    await page.getByRole("button", { name: "移除「今天」" }).click({ force: true });
    await expect(today).toHaveCount(0);
    // 完成
    await page.getByRole("button", { name: "完成" }).click();
    await expect(page.locator(".nook-widgets[data-editing]")).toHaveCount(0);

    // right-click → 大
    const t = (await page.locator("[data-widget=task]").boundingBox())!;
    await page.mouse.click(t.x + 100, t.y + 60, { button: "right" });
    await page.getByRole("menuitem", { name: "大小" }).hover();
    await page.getByRole("menuitemradio", { name: "大" }).click();
    await expect(page.locator("[data-widget=task]")).toHaveAttribute("data-size", "l");
    await page.waitForTimeout(700);
    const big = (await page.locator("[data-widget=task]").boundingBox())!;
    expect(Math.round(big.height)).toBe(320);
    // nothing overlaps after the resize
    const ids = ["clock", "task", "exam"];
    const boxes = await Promise.all(ids.map(async (id) => (await page.locator(`[data-widget=${id}]`).boundingBox())!));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i], B = boxes[j];
        expect(A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height).toBe(false);
      }
    expect(errors.filter((e) => !e.includes("Download the React DevTools"))).toEqual([]);
  });
  test("正在播放 follows every player: generated music, a YouTube station, a Spotify link", async ({ page }) => {
    test.setTimeout(90_000);
    await openRoom(page);
    await page.waitForFunction(() => !!(window as unknown as { __nook?: unknown }).__nook);
    await page.evaluate(() => (window as unknown as { __nook: { widgets: { getState: () => { setShow: (i: string, v: string) => void } } } }).__nook.widgets.getState().setShow("music", "always"));
    const w = page.locator("[data-widget=music]");
    await expect(w).toContainText("沒在播放");
    const panel = page.locator(".nook-panel");
    // generated
    await page.keyboard.press("m");
    await panel.getByRole("button", { name: "播放" }).first().click();
    await expect(w.getByRole("button", { name: "暫停" })).toBeVisible({ timeout: 10_000 });
    const generated = (await w.textContent()) ?? "";
    expect(generated).not.toContain("沒在播放");
    // YouTube station
    await panel.getByText("電台", { exact: true }).click();
    await panel.getByText("jazz lofi radio", { exact: false }).first().click();
    await expect(w).toContainText("jazz lofi radio", { timeout: 15_000 });
    // Spotify link (embed)
    await panel.getByText("我的連結", { exact: true }).click();
    await panel.getByRole("textbox", { name: "音樂連結" }).fill("https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn");
    await panel.getByRole("textbox", { name: "音樂連結" }).press("Enter");
    await expect(w).toContainText("lofi beats", { timeout: 20_000 });
  });
  test("drag the corner to resize: snaps to the sizes the widget has, others make room", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("3");
    await page.waitForTimeout(550);
    const clock = page.locator("[data-widget=clock]");
    await expect(clock).toHaveAttribute("data-size", "m");
    const b = (await clock.boundingBox())!;
    await clock.hover();
    const corner = clock.locator(".nook-widget-resize");
    const c = (await corner.boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + 10, c.y + 168, { steps: 8 });
    await page.mouse.up();
    await expect(clock).toHaveAttribute("data-size", "l");
    await page.waitForTimeout(700);
    const l = (await clock.boundingBox())!;
    expect(Math.round(l.x)).toBe(Math.round(b.x)); // the top-left corner stays
    expect(Math.round(l.height)).toBe(320);
    // and back down to small
    const c2 = (await corner.boundingBox())!;
    await page.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2);
    await page.mouse.down();
    await page.mouse.move(c2.x - 168, c2.y - 168, { steps: 8 });
    await page.mouse.up();
    await expect(clock).toHaveAttribute("data-size", "s");
    await page.waitForTimeout(700);
    const ids = ["clock", "today", "task"];
    const boxes = await Promise.all(ids.map(async (id) => (await page.locator(`[data-widget=${id}]`).boundingBox())!));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i], B = boxes[j];
        expect(A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height).toBe(false);
      }
  });
  test("時鐘 is StandBy: home widgets share one stack beside the big clock; scroll flips them", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("nook-widgets", JSON.stringify({ state: { show: { today: "home", weather: "home", task: "home", quote: "home", clock: "home" }, size: {}, opts: {}, order: ["quote"], pos: {} }, version: 3 })));
    await openRoom(page);
    const stack = page.locator(".nook-stack");
    await expect(stack).toBeVisible();
    await expect(stack.locator("[data-stack]")).toHaveCount(1); // one at a time
    await expect(stack.locator("[data-widget=quote]")).toBeVisible(); // the saved order leads
    await expect(page.locator("[data-stack][data-widget=clock]")).toHaveCount(0);
    // the big clock sits clear of the stack
    const face = (await page.locator(".nook-stage [role=timer]").first().boundingBox())!;
    const s = (await stack.boundingBox())!;
    expect(face.x + face.width).toBeLessThan(s.x);
    expect(face.x).toBeGreaterThan(0);
    // scroll flips to the next widget
    const card = (await stack.locator("[data-stack]").boundingBox())!;
    await page.mouse.move(card.x + 40, card.y + 40);
    await page.mouse.wheel(0, 120);
    await expect(stack.locator("[data-widget=quote]")).toHaveCount(0);
    // 氛圍 stays the pure scene: no widgets at all
    await page.keyboard.press("3");
    await expect(page.locator("[data-widget]")).toHaveCount(0);
  });
});
