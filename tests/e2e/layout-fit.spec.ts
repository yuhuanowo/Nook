import { expect, test, type Page } from "./fixtures";
import { openRoom, still } from "./helpers";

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
    await still(page);
    await expect(page.locator(".nook-widget-hidden")).toHaveCount(0);
    const plain = await clockBox(page);
    expect(plain.widgets).toBeGreaterThan(0);
    expect(plain.hit).toBe(false);
    await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (p: string) => void } } } }).__nook.ui.getState().openPanel("music"));
    await still(page);
    expect((await clockBox(page)).hit).toBe(false);
  });

test("a phone's clock page: a new room's own layout raises no doesn't-fit bar; one you add to does, and it can be put away for good @phone", async ({ page }) => {
  await openRoom(page);
  await still(page);
  const bar = page.locator(".nook-widget-hidden");
  await expect(bar).toHaveCount(0); // what a new room starts with isn't yours to sort out
  await page.evaluate(() => {
    const w = (window as unknown as { __nook: { widgets: { getState: () => { add: (p: string, i: string, s?: string) => string } } } }).__nook.widgets.getState();
    w.add("home", "quote", "m");
  });
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: "知道了" }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await openRoom(page);
  await still(page);
  await expect(bar).toHaveCount(0);
});
