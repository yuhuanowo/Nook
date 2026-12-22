import { expect, test, type Page } from "./fixtures";
import { openRoom, settled, still } from "./helpers";

/**
 * The room under a finger, at an iPad's size: no hover, no right click, small things pressed with something wide.
 * (tablet.spec.ts covers the layout at tablet widths; this one is about touch.)
 */
test.use({ viewport: { width: 1180, height: 734 }, hasTouch: true, isMobile: true });

const addTasks = async (page: Page, ...titles: string[]) => {
  await page.getByRole("toolbar", { name: "工具" }).getByRole("button", { name: /任務/ }).first().tap();
  const box = page.locator(".nook-panel input").first();
  for (const title of titles) {
    await box.fill(title);
    await box.press("Enter");
    await expect(page.locator(".nook-panel li", { hasText: title })).toBeVisible();
  }
};

/** One finger through the browser's own touch input: it scrolls, long-presses and cancels as a real one does. */
const finger = (cdp: Awaited<ReturnType<ReturnType<Page["context"]>["newCDPSession"]>>) => ({
  down: (x: number, y: number) => cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }),
  async move(x0: number, y0: number, x1: number, y1: number, steps = 14) {
    for (let i = 1; i <= steps; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }] });
      await new Promise((r) => setTimeout(r, 25));
    }
  },
  up: () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }),
});

test("@webkit a task's own buttons show without a mouse and work with a tap", async ({ page }) => {
  await openRoom(page);
  await addTasks(page, "微積分第三章");
  const row = page.locator(".nook-panel li", { hasText: "微積分第三章" });
  for (const name of [/拖曳排序/, "少一個番茄", "多一個番茄", /^日期/, "刪除"]) await expect(row.getByRole("button", { name })).toHaveCSS("opacity", "1");
  await row.getByRole("button", { name: "多一個番茄" }).tap();
  await expect(row).toContainText("0/2");
  await row.getByRole("button", { name: /^日期/ }).tap();
  await page.getByRole("button", { name: "明天" }).tap();
  await expect(row).toHaveCount(0);
});

test("@webkit a checkbox takes a finger that lands beside it", async ({ page }) => {
  await openRoom(page);
  await addTasks(page, "微積分第三章");
  await still(page);
  const box = page.getByRole("checkbox", { name: /微積分第三章/ });
  const r = (await box.boundingBox())!;
  await page.touchscreen.tap(r.x + r.width / 2, r.y - 6);
  await expect(box).toBeChecked();
});

test("@webkit where the page can't set a player's volume, the slider steps aside; Nook's own music keeps it", async ({ page }) => {
  // what an iPad's <audio> and <video> do with `volume`
  await page.addInitScript(() => Object.defineProperty(HTMLMediaElement.prototype, "volume", { get: () => 1, set: () => {} }));
  await page.route(/youtube/, (r) => r.abort());
  await openRoom(page);
  await page.getByRole("toolbar", { name: "工具" }).getByRole("button", { name: /音樂/ }).first().tap();
  const panel = page.locator(".nook-panel");
  await expect(panel.getByRole("slider", { name: "音樂音量" })).toBeVisible();
  await panel.getByText("電台", { exact: true }).tap();
  await panel.getByRole("button", { name: /Lofi/i }).first().tap();
  await expect(panel.getByText("音量請用裝置側邊的按鍵調整")).toBeVisible();
  await expect(panel.getByRole("slider", { name: "音樂音量" })).toHaveCount(0);
});

test("a finger drags a task to another place", async ({ page }) => {
  await openRoom(page);
  await addTasks(page, "甲", "乙", "丙");
  await still(page);
  const titles = () => page.locator(".nook-panel li p:first-child").allTextContents();
  const before = await titles();
  const grip = (n: number) =>
    page
      .locator(".nook-panel li")
      .nth(n)
      .getByRole("button", { name: /拖曳排序/ })
      .boundingBox();
  const a = (await grip(0))!;
  const b = (await grip(1))!;
  const f = finger(await page.context().newCDPSession(page));
  const [x, y] = [a.x + a.width / 2, a.y + a.height / 2];
  await f.down(x, y);
  await f.move(x, y, x, b.y + b.height / 2 + 6);
  await f.up();
  await expect.poll(titles).toEqual([before[1], before[0], before[2]]);
});

test("a widget held until it lifts follows the same finger down the page", async ({ page }) => {
  await openRoom(page);
  await settled(page);
  await page.getByRole("button", { name: "主畫面" }).first().tap();
  await still(page);
  const w = page.locator(".nook-widget").first();
  const key = await w.getAttribute("data-key");
  const r = (await w.boundingBox())!;
  const f = finger(await page.context().newCDPSession(page));
  const [x, y] = [r.x + 60, r.y + 22];
  await f.down(x, y);
  await expect(page.locator(".nook-widgets[data-editing]")).toBeVisible();
  await f.move(x, y, x, y + 160);
  // still in the hand, 160px lower: the browser didn't take the move as a scroll
  const held = page.locator(`.nook-widget[data-key="${key}"]`);
  await expect(held).toHaveAttribute("data-dragging", "true");
  expect((await held.boundingBox())!.y).toBeGreaterThan(r.y + 100);
  await f.up();
});

test("in a narrow window beside another app, the countdown chip and the widgets keep apart", async ({ page }) => {
  await page.setViewportSize({ width: 590, height: 734 });
  await openRoom(page);
  await page
    .getByRole("button", { name: /^主畫面/ })
    .first()
    .tap();
  await still(page);
  const chip = (await page.getByRole("toolbar", { name: "房間資訊" }).boundingBox())!;
  const first = (await page.locator(".nook-widget").first().boundingBox())!;
  expect(first.y).toBeGreaterThanOrEqual(chip.y + chip.height);
});

for (const [name, width, height, safe] of [
  ["an iPad lying down", 1180, 820, { top: 24, bottom: 20 }],
  ["an iPad standing up", 820, 1180, { top: 24, bottom: 20 }],
  ["an iPhone", 390, 844, { top: 47, bottom: 34 }],
] as const) {
  test(`${name}, with its status bar and home bar: the player, the dock and the companion's bubble keep apart`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: safe });
    await openRoom(page);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--safe-bottom").trim())).toBe(`${safe.bottom}px`);
    await page.getByRole("toolbar", { name: "工具" }).getByRole("button", { name: /音樂/ }).first().tap();
    await page.locator(".nook-panel").getByRole("button", { name: "播放" }).first().tap();
    await page.getByRole("toolbar", { name: "工具" }).getByRole("button", { name: /音樂/ }).first().tap();
    const player = page.locator(".nook-float").first();
    await expect(player).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".nook-panel")).toHaveCount(0);
    await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
    await page.evaluate(() =>
      (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({
        bubble: {
          id: "n",
          label: "今天第一次打開",
          text: "今天才第一次打開，窗外又下著雨，正好靜下來讀一點。我們先從一個 25 分鐘開始，好嗎？",
          action: { label: "開始第一個 25 分鐘", command: "start 25" },
        },
      }),
    );
    const bubble = page.locator("[data-nudge]");
    await expect(bubble).toBeVisible();
    const boxes = async () => {
      const [p, d, b] = await Promise.all([player, page.getByRole("toolbar", { name: "工具" }), bubble].map((l) => l.boundingBox()));
      return { p: p!, d: d!, b: b! };
    };
    await expect(async () => {
      const { p, d, b } = await boxes();
      expect(p.y + p.height).toBeLessThanOrEqual(d.y - 4);
      expect(d.y + d.height).toBeLessThanOrEqual(height - safe.bottom);
      expect(b.y + b.height <= p.y || b.x >= p.x + p.width).toBe(true);
      expect(b.y).toBeGreaterThanOrEqual(safe.top);
      expect(b.x + b.width).toBeLessThanOrEqual(width);
    }).toPass({ timeout: 5000 });
    if (process.env.NOOK_SHOTS) await page.screenshot({ path: `${process.env.NOOK_SHOTS}/safe-${width}.png` });
    // and the player's own buttons are under the finger, not under something else
    await player.getByRole("button", { name: "暫停" }).tap();
    await expect(player.getByRole("button", { name: "播放" })).toBeVisible();
  });
}
