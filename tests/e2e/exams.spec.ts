import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";
/** 加考試 on a widget opens straight into a new exam (it used to open the tasks panel and stop there). */
test("an exam added from the widget: name, a day from the picker, saved, shown in the widget and the calendar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRoom(page);
  await page.keyboard.press("4");
  await page.evaluate(() => {
    const w = (
      window as unknown as {
        __nook: { widgets: { getState: () => { boards: Record<string, { ids: string[] }>; add: (p: string, i: string, s?: string) => string; remove: (p: string, k: string) => void } } };
      }
    ).__nook.widgets.getState();
    for (const k of [...w.boards.desk.ids]) w.remove("desk", k);
    w.add("desk", "exam", "m");
    w.add("desk", "calendar", "l");
  });
  await page.waitForTimeout(1200);
  await page.locator("[data-widget=exam]").getByRole("button", { name: "加考試" }).click();
  await expect(page.getByLabel("考試名稱")).toBeVisible();
  await page.getByLabel("考試名稱").fill("電路學期末");
  await page.getByRole("button", { name: "考試日期" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /12月30日/ }).click();
  await page.getByRole("button", { name: "儲存" }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
  await expect(page.locator("[data-widget=exam]")).toContainText("電路學期末");
  await expect(page.locator("[data-widget=calendar]")).toContainText("電路學期末");
});
