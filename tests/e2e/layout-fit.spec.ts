import { expect, test, type Page } from "@playwright/test";
import { openRoom } from "./helpers";

/**
 * The clock and the widgets beside it share the screen at every window size: the widgets never
 * vanish because the clock grew a little too wide (1060×680, 1100×720 did), and an open panel
 * never slides the clock under them (1024×700 did: "21:09:4").
 */
const clockBox = (page: Page) =>
  page.evaluate(() => {
    const t = [...document.querySelectorAll<HTMLElement>(".nook-stage [role=timer]")].find((e) => {
      const b = e.getBoundingClientRect();
      return b.right > 0 && b.left < innerWidth;
    })!;
    const b = t.getBoundingClientRect();
    const ws = [...document.querySelectorAll<HTMLElement>(".nook-widget")].map((e) => e.getBoundingClientRect());
    return { hit: ws.some((w) => w.left < b.right && w.right > b.left && w.top < b.bottom && w.bottom > b.top), widgets: ws.length };
  });

for (const [w, h] of [
  [1024, 700],
  [1060, 680],
  [1100, 720],
  [1440, 900],
] as const)
  test(`clock and widgets share ${w}×${h}, with and without a panel`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await openRoom(page);
    await page.waitForTimeout(1500);
    await expect(page.locator(".nook-widget-hidden")).toHaveCount(0);
    const plain = await clockBox(page);
    expect(plain.widgets).toBeGreaterThan(0);
    expect(plain.hit).toBe(false);
    await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (p: string) => void } } } }).__nook.ui.getState().openPanel("music"));
    await page.waitForTimeout(900);
    expect((await clockBox(page)).hit).toBe(false);
  });

test("a phone's clock page: the doesn't-fit bar can be put away, and stays away @phone", async ({ page }) => {
  await openRoom(page);
  const bar = page.locator(".nook-widget-hidden");
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: "知道了" }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await openRoom(page);
  await page.waitForTimeout(800);
  await expect(bar).toHaveCount(0);
});
