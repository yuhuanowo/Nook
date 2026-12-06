import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

test.describe("tool panels", () => {
  test("each key opens its panel, one at a time, with a title", async ({ page }) => {
    await openRoom(page);
    const titles: Record<string, string> = { t: "今天的任務", s: "音景", m: "音樂", g: "場景", r: "一起讀", a: "讀書夥伴" };
    for (const [key, title] of Object.entries(titles)) {
      await page.keyboard.press(key);
      const panel = page.locator(".nook-panel");
      await expect(panel).toHaveCount(1);
      await expect(panel.getByRole("heading", { name: title })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(page.locator(".nook-panel")).toHaveCount(0);
  });

  test("the card's bottom edge stays put when switching, and the clock steps aside", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("t");
    await page.waitForTimeout(600);
    const b1 = await page.locator(".nook-panel").evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    await page.keyboard.press("g");
    await page.waitForTimeout(600);
    const b2 = await page.locator(".nook-panel").evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    expect(b2).toBe(b1);
    const shift = await page.locator(".nook-stage").evaluate((e) => getComputedStyle(e).translate);
    expect(shift).not.toBe("none");
  });

  test("tasks: add, see the estimate, tick one off", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("t");
    const input = page.getByPlaceholder(/新增任務/);
    for (const t of ["e2e 微積分", "e2e 英文"]) {
      await input.fill(t);
      await input.press("Enter");
    }
    const panel = page.locator(".nook-panel");
    await expect(panel.getByText("e2e 微積分")).toBeVisible();
    await expect(panel.getByText(/還有 \d+ 個番茄/)).toBeVisible();
    await panel.getByRole("checkbox").first().click();
    await expect(panel.getByText(/1 \/ \d+ 完成/)).toBeVisible();
  });

  test("settings opens from the centre, not a corner", async ({ page }) => {
    await openRoom(page);
    const frames: number[][] = [];
    await page.keyboard.press(",");
    for (let i = 0; i < 8; i++) {
      const r = await page.locator("[role=dialog]").evaluate((e) => {
        const b = e.getBoundingClientRect();
        return [b.left + b.width / 2, b.top + b.height / 2];
      });
      frames.push(r);
      await page.waitForTimeout(30);
    }
    // the dialog's centre stays near the viewport centre for the whole entrance
    for (const [x, y] of frames) {
      expect(Math.abs(x - 720)).toBeLessThan(40);
      expect(Math.abs(y - 450)).toBeLessThan(60);
    }
  });
});
