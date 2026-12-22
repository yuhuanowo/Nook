import { expect, test, type Page } from "./fixtures";
import { openRoom, still } from "./helpers";

const seedTimer = () =>
  localStorage.setItem(
    "nook-timer",
    JSON.stringify({
      state: {
        phase: "focus",
        minutes: { focus: 25, short: 5, long: 15 },
        roundsBeforeLong: 4,
        round: 0,
        status: "idle",
        endsAt: null,
        remainingMs: 25 * 60000,
        startedAt: null,
        elapsedBeforePauseMs: 0,
        runningSince: null,
        autoStartBreaks: true,
        autoStartFocus: false,
      },
      version: 1,
    }),
  );
/** the grid tests run on 主畫面 (the desktop page) with three widgets */
const seedWidgets = () =>
  !sessionStorage.getItem("seeded-widgets") &&
  sessionStorage.setItem("seeded-widgets", "1") === undefined &&
  localStorage.setItem(
    "nook-widgets",
    JSON.stringify({
      state: {
        boards: {
          home: { ids: [], pos: {}, size: {} },
          focus: { ids: [], pos: {}, size: {} },
          ambient: { ids: [], pos: {}, size: {} },
          desk: { ids: ["clock", "today", "task"], pos: {}, size: {} },
        },
        opts: {},
      },
      version: 4,
    }),
  );
/** the live grid: cell size and origin, as the layer reports it */
const gridOf = (page: Page) =>
  page.locator(".nook-widgets").evaluate((e) => ({
    cell: Number((e as HTMLElement).dataset.cell),
    x0: Number((e as HTMLElement).dataset.x0),
    y0: Number((e as HTMLElement).dataset.y0),
  }));
const timer = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nook-timer") || "{}").state);

async function inView(page: Page, sel: string) {
  const b = (await page.locator(sel).boundingBox())!;
  const vw = page.viewportSize()!;
  return b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width && b.y + b.height <= vw.height;
}

/** A widget that is fully on screen right now (the page may be scrolled), by its instance key. */
const onScreen = (page: Page) =>
  page.evaluate(() => {
    const vh = window.innerHeight - 80;
    const el = [...document.querySelectorAll<HTMLElement>("[data-widget]")].find((e) => {
      const r = e.getBoundingClientRect();
      return r.top > 60 && r.bottom < vh && r.height < 260;
    });
    return el?.dataset.key ?? "";
  });

test.describe("widgets", () => {
  test("widgets on 主畫面 stay put beside an open panel and when idle", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
    await still(page);
    for (const id of ["clock", "today", "task"]) await expect(page.locator(`[data-widget=${id}]`)).toBeVisible();
    await page.getByRole("button", { name: "音樂" }).first().click();
    await still(page);
    expect(await inView(page, "[data-widget=clock]")).toBe(true);
    await page.keyboard.press("Escape");
    // idle quiets the room but the widgets stay readable
    await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
    await still(page);
    const op = await page.locator("[data-widget=clock]").evaluate((e) => Number(getComputedStyle(e).opacity));
    expect(op).toBeGreaterThan(0.5);
  });

  test("a long press lifts it: snaps to the grid, pushes others aside, is remembered; a tap opens it (its menu in edit mode)", { tag: "@smoke" }, async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
    await still(page);
    const card = page.locator("[data-widget=clock]");
    // the grid the layer reports (cell size follows the window)
    const g = await gridOf(page);
    const st = g.cell + 16;
    const onGrid = async (sel: string) => {
      const b = (await page.locator(sel).boundingBox())!;
      const fx = (b.x - g.x0) / st;
      const fy = (b.y - g.y0) / st;
      return Math.abs(fx - Math.round(fx)) < 0.02 && Math.abs(fy - Math.round(fy)) < 0.02;
    };
    const b = (await card.boundingBox())!;
    await page.mouse.move(b.x + 30, b.y + 14);
    await page.mouse.down();
    await page.waitForTimeout(550); // a long press lifts it (iOS)
    await page.mouse.move(420, 330, { steps: 10 });
    // the grid shows while dragging
    await expect(page.locator(".nook-gridguide")).toBeVisible();
    await page.mouse.up();
    await expect(page.locator(".nook-gridguide")).toHaveCount(0);
    await still(page);
    expect(await onGrid("[data-widget=clock]")).toBe(true);
    const moved = (await card.boundingBox())!;
    expect(Math.abs(moved.x - 390)).toBeLessThan(st);
    await page.reload();
    await expect(card).toBeVisible();
    await still(page);
    expect(Math.abs((await card.boundingBox())!.x - moved.x)).toBeLessThan(2);

    // dropped on another widget: no overlap, the other one makes room
    const t = (await page.locator("[data-widget=today]").boundingBox())!;
    const c = (await card.boundingBox())!;
    await page.mouse.move(c.x + 30, c.y + 14);
    await page.mouse.down();
    await page.waitForTimeout(550); // a long press lifts it (iOS)
    await page.mouse.move(t.x + 30, t.y + 14, { steps: 10 });
    await page.mouse.up();
    await still(page);
    const boxes = await Promise.all(["clock", "today", "task"].map(async (id) => (await page.locator(`[data-widget=${id}]`).boundingBox())!));
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const A = boxes[i],
          B = boxes[j];
        expect(A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height).toBe(false);
      }
    for (const id of ["clock", "today", "task"]) expect(await onGrid(`[data-widget=${id}]`)).toBe(true);

    // past the edge it lands on the last cell, fully on screen
    const d = (await card.boundingBox())!;
    await page.mouse.move(d.x + 30, d.y + 14);
    await page.mouse.down();
    await page.waitForTimeout(550); // a long press lifts it (iOS)
    await page.mouse.move(5000, 5000, { steps: 5 });
    await page.mouse.up();
    await still(page);
    expect(await inView(page, "[data-widget=clock]")).toBe(true);

    // a lift leaves the page in edit mode (iOS): it jiggles, and a tap opens the widget's menu
    await expect(page.locator(".nook-widgets[data-editing]")).toHaveCount(1);
    const e = (await card.boundingBox())!;
    await page.mouse.click(e.x + e.width / 2, e.y + e.height - 20);
    await expect(page.getByRole("menuitem", { name: /移除「時鐘」/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.locator(".nook-widgets[data-editing]")).toHaveCount(0);
    // out of edit mode a tap opens what the widget shows: the clock → the 時鐘 page
    const f = (await card.boundingBox())!;
    await page.mouse.click(f.x + f.width / 2, f.y + f.height - 20);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nook-room")!).state.mode)).toBe("home");
  });

  test("move with the keyboard, one cell per arrow", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
    await still(page);
    const card = page.locator("[data-widget=today]");
    const before = (await card.boundingBox())!;
    await page.getByRole("button", { name: "移動「今天」" }).focus();
    const lifted = page.locator("[data-dragging]");
    await page.keyboard.press("Space");
    await expect(lifted).toHaveCount(1); // lifted: the arrows now move it
    await still(page); // and the lift itself has finished (it would read as a move)
    // one arrow at a time: the next one counts from where the last left it
    const arrow = async (k: string) => {
      const at = async () => JSON.stringify(await lifted.boundingBox());
      const was = await at();
      await page.keyboard.press(k);
      await expect.poll(at).not.toBe(was);
      await still(page); // it has glided to its new cell
    };
    for (let i = 0; i < 2; i++) await arrow("ArrowLeft");
    await arrow("ArrowDown");
    await page.keyboard.press("Space");
    await expect(lifted).toHaveCount(0); // dropped
    // moving put the page in edit mode (it jiggles): leave it to measure
    await expect(page.locator(".nook-widgets[data-editing]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".nook-widgets[data-editing]")).toHaveCount(0);
    await still(page);
    const after = (await card.boundingBox())!;
    const g = await gridOf(page);
    expect(Math.round(before.x - after.x)).toBe(2 * (g.cell + 16));
    expect(Math.round(after.y - before.y)).toBe(g.cell + 16);
  });

  test("the clock widget's button says what it does", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
    await still(page);
    const card = page.locator("[data-widget=clock]");
    await card.getByRole("button", { name: "開始專注" }).click();
    expect((await timer(page)).status).toBe("running");
    await card.getByRole("button", { name: "跳過這段" }).click();
    await expect(card.getByText("接下來短休息")).toBeVisible();
    await card.getByRole("button", { name: "開始短休息" }).click();
    await card.getByRole("button", { name: "暫停" }).click();
    await expect(card.getByRole("button", { name: "繼續短休息" })).toBeVisible();
  });

  test("right-click: its own options (clock seconds, today's goal)", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
    await still(page);
    const clock = page.locator("[data-widget=clock]");
    const b = (await clock.boundingBox())!;
    await page.mouse.click(b.x + 80, b.y + 60, { button: "right" });
    await page.getByRole("menuitem", { name: "秒數" }).hover();
    await page.getByRole("menuitemradio", { name: "開" }).click();
    await expect(clock.getByText(/\d{1,2}:\d{2}:\d{2}/)).toBeVisible();

    await page.keyboard.press("4");
    await still(page);
    const today = page.locator("[data-widget=today]");
    const t = (await today.boundingBox())!;
    await page.mouse.click(t.x + 60, t.y + 60, { button: "right" });
    await page.getByRole("menuitem", { name: "每日目標" }).hover();
    await page.getByRole("menuitemradio", { name: "180 分" }).click();
    await expect(today.getByRole("progressbar", { name: /今天 \d+ \/ 180 分鐘/ })).toBeVisible();
    // one goal: the widget's menu set the daily goal Settings → 統計 shows, and setting it there moves the ring
    await page.keyboard.press(",");
    const d = page.getByRole("dialog");
    await d.getByText("統計", { exact: true }).first().click();
    const goal = d.getByRole("spinbutton", { name: "每日目標（分鐘）" }).or(d.getByLabel("每日目標（分鐘）")).first();
    await expect(goal).toHaveValue("180");
    await goal.fill("90");
    await goal.press("Enter");
    await page.keyboard.press("Escape");
    await expect(today.getByRole("progressbar", { name: /今天 \d+ \/ 90 分鐘/ })).toBeVisible();
  });

  test("gallery: pick from the list (searchable), add a size, it goes on the grid", async ({ page }) => {
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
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
    await page.keyboard.press("4");
    await still(page);
    const today = page.locator("[data-widget=today]");
    const b = (await today.boundingBox())!;
    await page.mouse.move(b.x + 60, b.y + 60);
    await page.mouse.down();
    await page.waitForTimeout(700); // a long press lifts it, then we let go
    await page.mouse.up();
    await expect(page.locator(".nook-widgets[data-editing]")).toBeVisible();
    await expect(page.getByRole("button", { name: "完成", exact: true })).toBeVisible();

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
    await page.getByRole("button", { name: "完成", exact: true }).click();
    await expect(page.locator(".nook-widgets[data-editing]")).toHaveCount(0);

    // right-click → 大, once the page has finished re-packing after 完成 (a box read mid-animation
    // points at whichever widget is passing through that spot)
    let last = "";
    await expect
      .poll(
        async () => {
          const now = JSON.stringify(await page.locator("[data-widget=task]").boundingBox());
          const settled = now === last;
          last = now;
          return settled;
        },
        { intervals: [150] },
      )
      .toBe(true);
    const t = (await page.locator("[data-widget=task]").boundingBox())!;
    // its caption (the body has its own buttons, which keep their own right-click)
    await page.mouse.click(t.x + 40, t.y + 18, { button: "right" });
    await page.getByRole("menuitem", { name: "大小" }).hover();
    await page.getByRole("menuitemradio", { name: "大" }).click();
    await expect(page.locator("[data-widget=task]")).toHaveAttribute("data-size", "l");
    await still(page);
    const big = (await page.locator("[data-widget=task]").boundingBox())!;
    expect(Math.round(big.height)).toBe(2 * (await gridOf(page)).cell + 16);
    // nothing overlaps after the resize
    const ids = ["clock", "task", "exam"];
    const boxes = await Promise.all(ids.map(async (id) => (await page.locator(`[data-widget=${id}]`).boundingBox())!));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i],
          B = boxes[j];
        expect(A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height).toBe(false);
      }
    expect(errors.filter((e) => !e.includes("Download the React DevTools"))).toEqual([]);
  });
  test("正在播放 follows every player: generated music, a YouTube station, a Spotify link", async ({ page }) => {
    test.setTimeout(90_000);
    await openRoom(page);
    await page.waitForFunction(() => !!(window as unknown as { __nook?: unknown }).__nook);
    await page.evaluate(() =>
      (
        window as unknown as {
          __nook: {
            widgets: {
              getState: () => { add: (p: string, i: string) => void };
            };
          };
        }
      ).__nook.widgets
        .getState()
        .add("home", "music"),
    );
    const w = page.locator("[data-widget=music]");
    await expect(w).toContainText("放點音樂陪你讀");
    const panel = page.locator(".nook-panel");
    // generated
    await page.keyboard.press("m");
    await panel.getByRole("button", { name: "播放" }).first().click();
    await expect(w.getByRole("button", { name: "暫停" })).toBeVisible({
      timeout: 10_000,
    });
    const generated = (await w.textContent()) ?? "";
    expect(generated).not.toContain("放點音樂陪你讀");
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
    await page.keyboard.press("4");
    await still(page);
    const clock = page.locator("[data-widget=clock]");
    await expect(clock).toHaveAttribute("data-size", "m");
    const b = (await clock.boundingBox())!;
    await clock.hover();
    const corner = clock.locator(".nook-widget-resize");
    const c = (await corner.boundingBox())!;
    const g = await gridOf(page);
    const st = g.cell + 16;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + 10, c.y + st, { steps: 8 });
    await page.mouse.up();
    await expect(clock).toHaveAttribute("data-size", "l");
    await still(page);
    const l = (await clock.boundingBox())!;
    expect(Math.round(l.x)).toBe(Math.round(b.x)); // the top-left corner stays
    expect(Math.round(l.height)).toBe(2 * g.cell + 16);
    // and back down to small
    const c2 = (await corner.boundingBox())!;
    await page.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2);
    await page.mouse.down();
    await page.mouse.move(c2.x - st, c2.y - st, { steps: 8 });
    await page.mouse.up();
    await expect(clock).toHaveAttribute("data-size", "s");
    await still(page);
    const ids = ["clock", "today", "task"];
    const boxes = await Promise.all(ids.map(async (id) => (await page.locator(`[data-widget=${id}]`).boundingBox())!));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i],
          B = boxes[j];
        expect(A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height).toBe(false);
      }
  });
  test("時鐘 keeps its middle: widgets sit around the clock, a drop on it lands beside it; 氛圍 starts empty", async ({ page }) => {
    await openRoom(page);
    await still(page);
    const face = (await page.locator(".nook-stage [role=timer]").first().boundingBox())!;
    const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    for (const id of ["today", "weather"]) expect(overlaps((await page.locator(`[data-widget=${id}]`).boundingBox())!, face)).toBe(false);
    // drop the weather right on the clock: it goes to the nearest free cell instead
    const w = (await page.locator("[data-widget=weather]").boundingBox())!;
    await page.mouse.move(w.x + 40, w.y + 40);
    await page.mouse.down();
    await page.mouse.move(face.x + face.width / 2, face.y + face.height / 2, {
      steps: 10,
    });
    await page.mouse.up();
    await still(page);
    expect(overlaps((await page.locator("[data-widget=weather]").boundingBox())!, face)).toBe(false);
    // 4 = 主畫面 with its own widgets; 3 = 氛圍, none by default
    await page.keyboard.press("4");
    await expect(page.locator("[data-widget=calendar]")).toBeVisible();
    await page.keyboard.press("3");
    await expect(page.locator("[data-widget]")).toHaveCount(0);
  });
  test("like iOS the same widget can be added many times; each has its own size and options", async ({ page }) => {
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
    await page.keyboard.press("w");
    const gallery = page.locator(".nook-gallery");
    await gallery.getByRole("button", { name: "時鐘", exact: true }).click();
    await gallery.getByRole("button", { name: "加入「時鐘」（小）" }).click();
    await gallery.getByRole("button", { name: "加入「時鐘」（中）" }).click();
    const clocks = page.locator("[data-widget=clock]");
    await expect(clocks).toHaveCount(3);
    await expect(gallery.locator("[data-count]").first()).toHaveText("3");
    // keys are all different
    const keys = await clocks.evaluateAll((es) => es.map((e) => (e as HTMLElement).dataset.key));
    expect(new Set(keys).size).toBe(3);
    await page.keyboard.press("Escape");
    await still(page);
    // the menu on one copy changes only that copy
    const second = page.locator(`[data-key="${keys[1]}"]`);
    const b = (await second.boundingBox())!;
    await page.mouse.click(b.x + 60, b.y + 40, { button: "right" });
    await page.getByRole("menuitem", { name: "大小" }).hover();
    await page.getByRole("menuitemradio", { name: "大" }).click();
    await expect(second).toHaveAttribute("data-size", "l");
    await expect(page.locator(`[data-key="${keys[0]}"]`)).toHaveAttribute("data-size", "m");
    // remove one, the others stay
    const b2 = (await second.boundingBox())!;
    await page.mouse.click(b2.x + 60, b2.y + 40, { button: "right" });
    await page.getByRole("menuitem", { name: "移除「時鐘」" }).click();
    await expect(clocks).toHaveCount(2);
    // overlaps: none
    await still(page);
    const boxes = await page.locator("[data-widget]").evaluateAll((es) => es.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, c] = [boxes[i], boxes[j]];
        expect(a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1).toBe(false);
      }
  });
  test("a widget with no room beside the clock steps down a size, and one that still doesn't fit is listed (move to 主畫面 / remove)", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await openRoom(page);
    await page.evaluate(() => {
      const w = (window as unknown as { __nook: { widgets: { getState: () => { add: (p: string, i: string, s?: string) => string } } } }).__nook.widgets.getState();
      for (const id of ["week", "calendar", "notes", "music", "quote", "exam"]) w.add("home", id, id === "calendar" ? "l" : "m");
    });
    await still(page);
    // the medium 本週 is there, as a small one
    await expect(page.locator("[data-widget=week]")).toHaveAttribute("data-size", "s");
    await page.keyboard.press("w");
    const bar = page.locator(".nook-widget-hidden");
    await expect(bar).toContainText("這頁放不下");
    await bar.getByRole("button", { name: "移到主畫面" }).click();
    await expect(bar).toHaveCount(0);
    await page.keyboard.press("Escape");
    // it now lives on 主畫面
    const desk = await page.evaluate(() => (window as unknown as { __nook: { widgets: { getState: () => { boards: { desk: { ids: string[] } } } } } }).__nook.widgets.getState().boards.desk.ids);
    expect(desk.some((k) => k.startsWith("quote"))).toBe(true);
  });
  test("switching pages doesn't glide a widget from where it sat on the last page", async ({ page }) => {
    await openRoom(page);
    await still(page);
    const before = await page.locator("[data-key=today]").elementHandle();
    await page.keyboard.press("2");
    // 專注 has its own 今天: a new element popping in, not the old one sliding over
    expect(await page.evaluate((e) => (e as Element).isConnected, before)).toBe(false);
    await expect(page.locator("[data-key=today]")).toBeVisible();
  });
  test("主畫面 never hides a widget: when they don't fit it scrolls, and dragging still lands on the right cell", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 760 });
    await openRoom(page);
    await page.evaluate(() => {
      const w = (window as unknown as { __nook: { widgets: { getState: () => { add: (p: string, i: string, s?: string) => string } } } }).__nook.widgets.getState();
      for (const id of ["notes", "sounds", "clock", "countdown", "alarm", "together", "clock", "notes", "quote", "week", "weather", "music"]) w.add("desk", id, "m");
    });
    await page.keyboard.press("4");
    await still(page);
    const n = await page.evaluate(() => (window as unknown as { __nook: { widgets: { getState: () => { boards: { desk: { ids: string[] } } } } } }).__nook.widgets.getState().boards.desk.ids.length);
    await expect(page.locator("[data-widget]")).toHaveCount(n);
    const layer = page.locator(".nook-widgets");
    expect(await layer.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 2000);
    await still(page);
    const card = page.locator(`[data-key="${await onScreen(page)}"]`);
    const b = (await card.boundingBox())!;
    // positions on the page itself (a press near the layer's top edge may scroll it a little as the card lifts)
    const scrollBefore = await layer.evaluate((e) => e.scrollTop);
    const st = (await gridOf(page)).cell + 16;
    // hold its empty top-right corner (its own controls — the minutes field, the presets — take a press themselves)
    const hx = b.x + b.width - 24;
    const hy = b.y + 18;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.waitForTimeout(550); // a long press lifts it (iOS)
    // one cell over (towards the side that has room) and one down
    const dx = b.x - st > 40 ? -st : st;
    await page.mouse.move(hx + dx, hy + st, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.press("Escape"); // out of edit mode (no jiggle) to measure
    await still(page);
    const a = (await card.boundingBox())!;
    const dy = a.y + (await layer.evaluate((e) => e.scrollTop)) - (b.y + scrollBefore);
    // it moved, and it sits exactly on the grid (a whole number of cells from where it was)
    expect(Math.abs(a.x - b.x) + Math.abs(dy)).toBeGreaterThan(st / 2);
    for (const d of [a.x - b.x, dy]) expect(Math.abs(d / st - Math.round(d / st))).toBeLessThan(0.02);
  });
  test("主畫面 dragging: never cut off, holding near the bottom scrolls (and stops at the end), the drop lands on a cell", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 760 });
    await openRoom(page);
    await page.evaluate(() => {
      const w = (window as unknown as { __nook: { widgets: { getState: () => { add: (p: string, i: string, s?: string) => string } } } }).__nook.widgets.getState();
      for (const id of ["notes", "sounds", "clock", "countdown", "alarm", "together", "clock", "notes", "quote", "week", "weather", "music"]) w.add("desk", id, "m");
    });
    await page.keyboard.press("4");
    await still(page);
    const layer = page.locator(".nook-widgets");
    const max = await layer.evaluate((e) => e.scrollHeight - e.clientHeight);
    const card = page.locator(`[data-key="${await onScreen(page)}"]`);
    const c = (await card.boundingBox())!;
    await page.mouse.move(c.x + 40, c.y + 30);
    await page.mouse.down();
    await page.waitForTimeout(550); // a long press lifts it (iOS)
    await page.mouse.move(c.x + 40, 735, { steps: 12 });
    // holding near the bottom scrolls the page on its own, down to the end
    await expect.poll(() => layer.evaluate((e) => e.scrollTop), { intervals: [200] }).toBeGreaterThan(50);
    await expect.poll(() => layer.evaluate((e) => e.scrollTop), { intervals: [200] }).toBeGreaterThanOrEqual(max - 1);
    await page.waitForTimeout(500); // time under test: still holding at the bottom, it must stop at the end, not run past it
    // it scrolled, but not past the end of the page
    const sy = await layer.evaluate((e) => e.scrollTop);
    expect(sy).toBeGreaterThan(50);
    expect(sy).toBeLessThanOrEqual(max + 1);
    // the card being dragged isn't faded or clipped
    expect(await card.evaluate((e) => getComputedStyle(e).maskImage)).toBe("none");
    await page.mouse.up();
    await still(page);
    const g = await gridOf(page);
    const top = (await card.boundingBox())!.y + (await layer.evaluate((e) => e.scrollTop));
    const f = (top - g.y0) / (g.cell + 16);
    expect(Math.abs(f - Math.round(f))).toBeLessThan(0.02);
  });
  test("idle (any page, 主畫面 too): what's playing stays on screen; the dock goes", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("m");
    await page.locator(".nook-panel").getByRole("button", { name: "播放" }).first().click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("4");
    const player = page.locator(".nook-float").first();
    await expect(player).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
    await still(page);
    await expect(player).toBeVisible();
    await expect(page.locator('button[aria-label="登入，跨裝置同步"]').first()).toBeHidden();
  });
  test("press and move straight away (a swipe) doesn't move a widget or start edit mode", async ({ page }) => {
    await page.addInitScript(seedWidgets);
    await openRoom(page);
    await page.keyboard.press("4");
    await still(page);
    const card = page.locator("[data-widget=clock]");
    const b = (await card.boundingBox())!;
    await page.mouse.move(b.x + 30, b.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x - 250, b.y + 200, { steps: 6 });
    await page.mouse.up();
    await still(page);
    const a = (await card.boundingBox())!;
    expect(Math.round(a.x)).toBe(Math.round(b.x));
    expect(Math.round(a.y)).toBe(Math.round(b.y));
    await expect(page.locator(".nook-widgets[data-editing]")).toHaveCount(0);
  });
});
