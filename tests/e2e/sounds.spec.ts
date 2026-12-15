import { expect, test } from "@playwright/test";
import { openRoom, pickDay } from "./helpers";

const mix = (page: import("@playwright/test").Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nook-bridge") || "{}").state?.mix ?? {});

test.describe("sounds", () => {
  test("toggle a sound, set its own volume, apply a preset", { tag: "@smoke" }, async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("s");
    const panel = page.locator(".nook-panel");
    const cafe = panel.getByRole("button", { name: "咖啡廳", exact: true });
    await cafe.click();
    await expect(cafe).toHaveAttribute("aria-pressed", "true");
    expect((await mix(page)).cafe).toBeGreaterThan(0);
    const slider = panel.getByRole("slider", { name: "咖啡廳音量" });
    await slider.focus();
    await page.keyboard.press("End");
    expect((await mix(page)).cafe).toBe(1);
    await cafe.click();
    expect((await mix(page)).cafe ?? 0).toBe(0);

    await panel.getByRole("button", { name: "組合", exact: true }).click();
    const before = JSON.stringify(await mix(page));
    await panel
      .locator("button")
      .filter({ hasNotText: /^(聲音|組合)$/ })
      .filter({ hasText: /\S/ })
      .nth(0)
      .click();
    await expect.poll(async () => JSON.stringify(await mix(page))).not.toBe(before);
  });

  test("share link carries the mix and opens it elsewhere", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openRoom(page);
    await page.keyboard.press("s");
    await page.locator(".nook-panel").getByRole("button", { name: "複製這組聲音的分享連結" }).click();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toMatch(/mix=/);
    const other = await context.newPage();
    await other.goto(url);
    await expect(other.locator(".nook-stage")).toBeAttached();
    const sharedMix = () => other.evaluate(() => JSON.parse(localStorage.getItem("nook-bridge") || "{}").state?.mix ?? {});
    await expect.poll(async () => Object.keys(await sharedMix()).length).toBeGreaterThan(0);
  });

  test("sleep timer counts down from the moon button", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("s");
    await page.locator(".nook-panel").getByRole("button", { name: "睡眠計時" }).click();
    await page.getByRole("menuitem").first().click();
    await expect(page.locator(".nook-panel").getByRole("button", { name: /分鐘後停止/ })).toBeVisible();
  });
});

test.describe("exams", () => {
  test("add an exam and see the countdown in the top bar", async ({ page }) => {
    await openRoom(page);
    await page
      .getByRole("button", { name: /考試倒數/ })
      .first()
      .click();
    await page.getByRole("button", { name: "新增考試" }).click();
    await page.getByLabel("考試名稱").fill("e2e 電路學期末");
    // 10 days and an hour and a half (whole minutes either side of the boundary read the same), in the
    // page's own time zone: this test process may run in another (CI's is UTC, the browser Taipei)
    const local = await page.evaluate(() => {
      const d = new Date(Date.now() + 10 * 86_400_000 + 90 * 60_000);
      return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    });
    await pickDay(page, page.getByRole("button", { name: "考試日期" }), local.slice(0, 10));
    await page.getByLabel("考試時間").fill(local.slice(11, 16));
    await page.getByRole("button", { name: "儲存" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /考試倒數：e2e 電路學期末，還有 10 天 1 小時/ }).first()).toBeVisible();
  });
});
