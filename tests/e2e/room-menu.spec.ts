import { test, expect } from "@playwright/test";
import { openRoom } from "./helpers";

test.describe("the room is an app", () => {
  test("right-click anywhere opens Nook's menu (a widget opens its own); it never flashes in a corner", async ({ page }) => {
    await openRoom(page);
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const w = window as unknown as { __pos: string[] };
      w.__pos = [];
      const tick = () => {
        const m = document.querySelector("[role=menu]");
        if (m) {
          const r = m.getBoundingClientRect();
          w.__pos.push(`${Math.round(r.left)},${Math.round(r.top)}`);
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
    await page.mouse.click(600, 300, { button: "right" });
    await expect(page.locator(".nook-roommenu")).toBeVisible();
    await page.getByRole("menuitemradio", { name: /主畫面/ }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nook-room")!).state.mode)).toBe("desk");
    await page.waitForTimeout(400);
    const w = (await page.locator("[data-widget]").first().boundingBox())!;
    await page.mouse.click(w.x + 50, w.y + 50, { button: "right" });
    await expect(page.getByRole("menuitem", { name: "大小" })).toBeVisible();
    await expect(page.locator(".nook-roommenu")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const pos = await page.evaluate(() => (window as unknown as { __pos: string[] }).__pos);
    expect(pos.filter((p) => Number(p.split(",")[0]) < 100 && Number(p.split(",")[1]) < 100)).toEqual([]);
  });

  test("dragging across the page selects no text; text fields still do", async ({ page }) => {
    await openRoom(page);
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(1000, 600, { steps: 6 });
    await page.mouse.up();
    expect(await page.evaluate(() => String(getSelection()))).toBe("");
    await page.keyboard.press("Control+k");
    const field = page.getByRole("combobox", { name: "想做什麼？" });
    await field.fill("全螢幕");
    expect(await field.evaluate((e) => getComputedStyle(e).userSelect)).toBe("text");
  });

  test("hidden controls can't be hovered or clicked (edit mode hides the dock)", async ({ page }) => {
    await openRoom(page);
    const acct = page.locator('button[aria-label="登入，跨裝置同步"]').first();
    await expect(acct).toBeVisible();
    await page.keyboard.press("w");
    await expect(acct).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(acct).toBeVisible();
  });
});
