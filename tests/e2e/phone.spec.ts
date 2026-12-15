import { expect, test } from "@playwright/test";
import { openRoom, settled } from "./helpers";

const inside = async (page: import("@playwright/test").Page, sel: string) =>
  page
    .locator(sel)
    .first()
    .evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1;
    });

test.describe("phone @phone", () => {
  test("the clock and every panel fit on the screen", { tag: "@smoke" }, async ({ page }) => {
    await openRoom(page);
    const face = await page.evaluate(() => {
      const f = [...document.querySelectorAll(".nook-stage [role=timer]")].find((e) => {
        const r = e.getBoundingClientRect();
        return r.right > 0 && r.left < innerWidth;
      })!;
      const rs = [...f.children].map((k) => k.getBoundingClientRect());
      return { l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)) };
    });
    expect(face.l).toBeGreaterThanOrEqual(0);
    expect(face.r).toBeLessThanOrEqual(390);
    for (const name of ["任務", "音景", "音樂", "場景", "一起讀"]) {
      await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
      await expect(page.locator(".nook-panel")).toBeVisible();
      await settled(page);
      expect(await inside(page, ".nook-panel"), `${name} panel off screen`).toBe(true);
      // the clock steps out of the way on phones
      expect(Number(await page.locator(".nook-stage").evaluate((e) => getComputedStyle(e).opacity))).toBeLessThan(0.2);
      await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
      await expect(page.locator(".nook-panel")).toHaveCount(0);
    }
  });

  test("the companion opens as a bottom panel above the dock, inside the screen", async ({ page }) => {
    await openRoom(page);
    await page.getByRole("button", { name: /^讀書夥伴/ }).click();
    const sheet = page.locator("#nook-companion");
    await expect(sheet).toBeVisible();
    await settled(page);
    expect(await inside(page, "#nook-companion")).toBe(true);
    const b = (await sheet.boundingBox())!;
    const dock = (await page.getByRole("toolbar", { name: "工具", exact: true }).boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(dock.y);
    expect(Math.round(b.width)).toBe(page.viewportSize()!.width - 32);
    await page.getByRole("button", { name: /^讀書夥伴/ }).click();
    await expect(sheet).toHaveCount(0);
  });

  test("settings: pick a section from the menu", async ({ page }) => {
    await openRoom(page);
    await page.getByRole("button", { name: /^設定/ }).click();
    const d = page.getByRole("dialog");
    await expect(d).toBeVisible();
    expect(await inside(page, "[role=dialog]")).toBe(true);
    await d.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "計時器" }).click();
    await expect(d.getByRole("heading", { name: "計時器" })).toBeVisible();
  });

  test("sign-in panel fits", async ({ page }) => {
    await openRoom(page);
    await page.getByRole("button", { name: /登入，跨裝置同步/ }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "登入窩 Nook" })).toBeVisible();
    expect(await inside(page, "[role=dialog]")).toBe(true);
  });
});
