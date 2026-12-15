import { expect, test } from "@playwright/test";
import { openRoom, settled } from "./helpers";

/*
 * The room loads its panels, settings and dialogs as separate chunks (first-load speed), and preloads them right after
 * the first paint. After that the app must work with no network at all: every panel, every settings pane and the
 * dialogs open, and nothing asks the network for code.
 */
const ui = (page: import("@playwright/test").Page, fn: string, ...args: unknown[]) =>
  page.evaluate(
    ([f, a]) =>
      ((window as unknown as { __nook: { ui: { getState: () => Record<string, (...x: unknown[]) => void> } } }).__nook.ui.getState()[f as string] as (...x: unknown[]) => void)(...(a as unknown[])),
    [fn, args] as const,
  );

test("everything still opens after the network goes away", { tag: "@smoke" }, async ({ page, context }) => {
  test.setTimeout(120_000);
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { ui?: unknown } }).__nook?.ui);
  // the idle preload (a couple of seconds after the room appears) fetches the panels' code: wait for it to start, then for the network to go quiet
  const scripts = () => page.evaluate(() => performance.getEntriesByType("resource").filter((e) => /\/_next\/.*\.js/.test(e.name)).length);
  const atOpen = await scripts();
  await expect.poll(scripts, { timeout: 20_000 }).toBeGreaterThan(atOpen);
  await page.waitForLoadState("networkidle");
  const failed: string[] = [];
  page.on("requestfailed", (r) => {
    if (/\/_next\//.test(r.url())) failed.push(r.url());
  });
  await context.setOffline(true);

  for (const id of ["tasks", "library", "sounds", "music", "scenes", "together"]) {
    await ui(page, "openPanel", id);
    await expect(page.locator("#nook-panel")).toBeVisible();
    await settled(page);
  }
  await ui(page, "openPanel", "companion");
  await expect(page.locator("#nook-companion")).toBeVisible();
  await ui(page, "openPanel", null);

  for (const tab of ["scene", "clock", "look", "alarms", "timer", "stats", "account", "about"]) {
    await ui(page, "setSettings", true, tab);
    await expect(page.getByRole("dialog").first()).toBeVisible();
    await settled(page);
  }
  await ui(page, "setSettings", false);
  await ui(page, "setPalette", true);
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await ui(page, "setPalette", false);
  await page.evaluate(() => (window as unknown as { __nook: { ui: { setState: (s: object) => void } } }).__nook.ui.setState({ shortcuts: true }));
  await expect(page.getByRole("dialog").first()).toBeVisible();
  expect(failed).toEqual([]);
});
