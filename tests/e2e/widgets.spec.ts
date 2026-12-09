import { expect, test, type Page } from "@playwright/test";
import { openRoom } from "./helpers";

const seedTimer = () =>
  localStorage.setItem(
    "nook-timer",
    JSON.stringify({ state: { phase: "focus", minutes: { focus: 25, short: 5, long: 15 }, roundsBeforeLong: 4, round: 0, status: "idle", endsAt: null, remainingMs: 25 * 60000, startedAt: null, elapsedBeforePauseMs: 0, runningSince: null, autoStartBreaks: true, autoStartFocus: false }, version: 1 }),
  );
const timer = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nook-timer") || "{}").state);

async function inView(page: Page, sel: string) {
  const b = (await page.locator(sel).boundingBox())!;
  const vw = page.viewportSize()!;
  return b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width && b.y + b.height <= vw.height;
}

test.describe("widgets", () => {
  test("氛圍 shows the default widgets; they stay put beside an open panel and when idle", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await openRoom(page);
    await page.keyboard.press("3");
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

  test("drag with the mouse, remembered after reload, kept on screen, double-click puts it back", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await openRoom(page);
    await page.keyboard.press("3");
    const card = page.locator("[data-widget=clock]");
    const b = (await card.boundingBox())!;
    await page.mouse.move(b.x + 30, b.y + 14);
    await page.mouse.down();
    await page.mouse.move(400, 300, { steps: 10 });
    await page.mouse.up();
    const moved = (await card.boundingBox())!;
    expect(Math.abs(moved.x - 370)).toBeLessThan(4);
    expect(Math.abs(moved.y - 286)).toBeLessThan(4);
    await page.reload();
    await expect(card).toBeVisible();
    expect(Math.abs((await card.boundingBox())!.x - moved.x)).toBeLessThan(4);

    // past the edge it stays fully on screen
    const c = (await card.boundingBox())!;
    await page.mouse.move(c.x + 30, c.y + 14);
    await page.mouse.down();
    await page.mouse.move(5000, 5000, { steps: 5 });
    await page.mouse.up();
    expect(await inView(page, "[data-widget=clock]")).toBe(true);

    await card.locator("p").first().dblclick();
    const home = (await card.boundingBox())!;
    expect(home.x + home.width).toBeGreaterThan(page.viewportSize()!.width - 60);
    expect(home.y).toBeLessThan(140);
  });

  test("drag with the keyboard", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await openRoom(page);
    await page.keyboard.press("3");
    const card = page.locator("[data-widget=today]");
    const before = (await card.boundingBox())!;
    await page.getByRole("button", { name: "移動「今天」" }).focus();
    const key = async (k: string) => {
      await page.keyboard.press(k);
      await page.waitForTimeout(60);
    };
    await key("Space");
    for (let i = 0; i < 4; i++) await key("ArrowLeft");
    await key("ArrowDown");
    await key("Space");
    const after = (await card.boundingBox())!;
    expect(before.x - after.x).toBeGreaterThan(60);
    expect(after.y - before.y).toBeGreaterThan(10);
  });

  test("the clock widget's button says what it does", async ({ page }) => {
    await page.addInitScript(seedTimer);
    await openRoom(page);
    await page.keyboard.press("3");
    const card = page.locator("[data-widget=clock]");
    await card.getByRole("button", { name: "開始專注" }).click();
    expect((await timer(page)).status).toBe("running");
    await card.getByRole("button", { name: "跳過這段" }).click();
    await expect(card.getByText("接下來短休息")).toBeVisible();
    await card.getByRole("button", { name: "開始短休息" }).click();
    await card.getByRole("button", { name: "暫停" }).click();
    await expect(card.getByRole("button", { name: "繼續短休息" })).toBeVisible();
  });

  test("settings: a widget set to 常駐 shows in every mode; 關 hides it", async ({ page }) => {
    await openRoom(page);
    await expect(page.locator("[data-widget]")).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "想做什麼？" }).fill("小工具");
    await page.keyboard.press("Enter");
    const row = page.locator("div", { has: page.getByText("考試倒數", { exact: true }) }).filter({ has: page.getByRole("button", { name: "常駐" }) }).last();
    await row.getByRole("button", { name: "常駐" }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-widget=exam]")).toBeVisible();
    await expect(page.locator("[data-widget=exam]")).toContainText("還沒有要考的試");
    await page.keyboard.press("2");
    await expect(page.locator("[data-widget=exam]")).toBeVisible();
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "想做什麼？" }).fill("小工具");
    await page.keyboard.press("Enter");
    await row.getByRole("button", { name: "關" }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-widget=exam]")).toHaveCount(0);
  });
});
