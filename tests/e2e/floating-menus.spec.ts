import { expect, test, type Locator, type Page } from "./fixtures";
import { openRoom, settled } from "./helpers";

/*
 * Lists that open out of a panel are drawn at the end of <body>. Used here as a hand uses them (wheel, then a press on
 * what is under the pointer, never Playwright's own scrolling or a synthetic click), in Chromium and in WebKit: choosing
 * a model once closed the whole companion panel, and the list jumped to its top while it was scrolled.
 */

const MODELS = Array.from({ length: 24 }, (_, i) => ({ id: `m-${i}`, label: `Model ${i}`, provider: "other", thinking: i % 2 === 0, images: false }));

const openPanel = (page: Page, panel: string) =>
  page.evaluate((p) => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (p: string) => void } } } }).__nook.ui.getState().openPanel(p), panel);

/** The panel the room holds open: the card itself stays on screen for its closing animation. */
const openNow = (page: Page) => page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { panel: string | null } } } }).__nook.ui.getState().panel);

async function press(page: Page, at: Locator) {
  const b = (await at.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.up();
}

/** What the pointer is over: the option whose box holds the middle of the list. */
async function underPointer(list: Locator) {
  return list.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const options = [...el.querySelectorAll("[role=option]")];
    const mid = r.top + r.height / 2;
    const hit = options.reduce((a, b) => {
      const d = (e: Element) => Math.abs(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2 - mid);
      return d(b) < d(a) ? b : a;
    });
    return hit.getAttribute("aria-label")!;
  });
}

// WebKit lets the service worker make the page's requests, past page.route
test.use({ serviceWorkers: "block" });

test.describe("lists opened from a panel", { tag: ["@webkit", "@smoke"] }, () => {
  test("a model far down the companion's list can be scrolled to and chosen", async ({ page }) => {
    await page.route("**/api/agent/status", (route) =>
      route.fulfill({ json: { enabled: true, needsLogin: false, keySource: "site", limit: null, used: null, models: MODELS, model: "m-0", fastModel: "m-0", search: null } }),
    );
    await openRoom(page);
    await openPanel(page, "companion");
    const sheet = page.locator("#nook-companion");
    const trigger = sheet.locator("[data-model-trigger]");
    await expect(trigger).toContainText("Model 0");
    await settled(page);
    await press(page, trigger);
    const list = page.getByRole("listbox");
    await expect(list.getByRole("option", { name: "Model 0", exact: true })).toBeFocused();

    const b = (await list.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => list.evaluate((e) => e.scrollTop)).toBeGreaterThan(300);
    // a measure that throws it back comes a frame after the scroll
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    expect(await list.evaluate((e) => e.scrollTop)).toBeGreaterThan(300);

    const name = await underPointer(list);
    await press(page, list.getByRole("option", { name, exact: true }));
    await expect(list).toHaveCount(0);
    expect(await openNow(page)).toBe("companion");
    await expect(trigger).toContainText(name);

    // a press on a group's name does nothing; Escape then closes the list and leaves the panel
    await press(page, trigger);
    await expect(list.getByRole("option", { name: "Model 0", exact: true })).toBeFocused();
    await press(page, list.getByText("預設", { exact: true }));
    await expect(list).toBeVisible();
    await expect(list.getByRole("option", { name: "Model 0", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    expect(await openNow(page)).toBe("companion");
  });

  test("a subject can be chosen in the tasks panel, and Escape closes only its list", async ({ page }) => {
    await openRoom(page);
    await openPanel(page, "tasks");
    const panel = page.locator("#nook-panel");
    const field = panel.getByPlaceholder("科目");
    for (const name of ["線性代數", "普通物理"]) {
      await field.fill(name);
      await field.press("Enter");
      await expect(field).toHaveValue(name);
      await panel.getByRole("button", { name: "清除科目" }).click();
      await expect(field).toHaveValue("");
    }
    await settled(page);
    const option = page.locator("[data-placement]").getByText("線性代數", { exact: true });
    if (!(await option.isVisible())) await press(page, panel.getByRole("button", { name: "選擇科目" }));
    await expect(option).toBeVisible();
    await press(page, option);
    await expect(field).toHaveValue("線性代數");
    expect(await openNow(page)).toBe("tasks");

    await field.focus();
    if (!(await option.isVisible())) await page.keyboard.press("ArrowDown");
    await expect(option).toBeVisible();
    // a press on the list's edge picks nothing and takes focus off the field: Escape is still the list's
    const edge = (await page.locator("[data-placement]").filter({ hasText: "線性代數" }).boundingBox())!;
    await page.mouse.move(edge.x + edge.width / 2, edge.y + 2);
    await page.mouse.down();
    await page.mouse.up();
    await expect(option).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(option).toHaveCount(0);
    expect(await openNow(page)).toBe("tasks");
  });

  test("Escape on the language list closes the list, not the settings", async ({ page }) => {
    await openRoom(page);
    await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { setSettings: (v: boolean, tab: string) => void } } } }).__nook.ui.getState().setSettings(true, "look"));
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await settled(page);
    await dialog.getByRole("button", { name: /^語言 Language/ }).click();
    const list = page.locator("[data-placement]").filter({ hasText: "English" });
    await expect(list).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { settings: boolean } } } }).__nook.ui.getState().settings)).toBe(true);
  });
});
