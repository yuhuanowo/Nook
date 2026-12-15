import { expect, test, type Page } from "@playwright/test";
import { ensureAdmin } from "./admin-grant";
import { openRoom } from "./helpers";

/*
 * The screenshots in README.md and docs/: run `NOOK_DOC_SHOTS=docs/images pnpm exec playwright test doc-screenshots`
 * against the dev server to retake them all after a UI change. Skipped otherwise.
 */
const OUT = process.env.NOOK_DOC_SHOTS;
test.skip(!OUT, "set NOOK_DOC_SHOTS to the folder to write the screenshots to");
test.describe.configure({ mode: "serial" });

type Ui = { getState: () => { openPanel: (p: string | null) => void; setSettings: (v: boolean, tab?: string) => void; setPalette: (v: boolean) => void } };
const ui = async (page: Page, call: (ui: Ui) => void) => {
  await page.waitForFunction(() => !!(window as unknown as { __nook?: unknown }).__nook);
  await page.evaluate(`(${call.toString()})(window.__nook.ui)`);
};
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(900); // let panels finish sliding in and pictures fade up
  await page.screenshot({ path: `${OUT}/${name}.png` });
};
const room = async (page: Page) => {
  await openRoom(page);
  await ui(page, () => {});
};

test("the room, page by page", async ({ page }) => {
  await room(page);
  await shot(page, "room");
  for (const [key, name] of [
    ["2", "focus"],
    ["3", "ambience"],
    ["4", "home"],
  ] as const) {
    await page.keyboard.press(key);
    await shot(page, name);
  }
});

test("panels", async ({ page }) => {
  await room(page);
  for (const p of ["scenes", "sounds", "music", "tasks", "library", "companion", "together"]) {
    await ui(page, new Function(`return (ui) => ui.getState().openPanel(${JSON.stringify(p)})`)() as (ui: Ui) => void);
    await shot(page, `panel-${p}`);
  }
  await ui(page, (u) => u.getState().openPanel(null));
});

test("settings and the command palette", async ({ page }) => {
  await room(page);
  for (const tab of ["look", "clock", "timer", "stats"]) {
    await ui(page, new Function(`return (ui) => ui.getState().setSettings(true, ${JSON.stringify(tab)})`)() as (ui: Ui) => void);
    await shot(page, `settings-${tab}`);
  }
  await ui(page, (u) => u.getState().setSettings(false));
  await ui(page, (u) => u.getState().setPalette(true));
  await shot(page, "palette");
});

test("sign-in", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading").first()).toBeVisible();
  await shot(page, "login");
});

test("English", async ({ browser }) => {
  const page = await (await browser.newContext({ locale: "en-US", viewport: { width: 1440, height: 900 } })).newPage();
  await room(page);
  await shot(page, "room-en");
  await ui(page, (u) => u.getState().openPanel("companion"));
  await shot(page, "panel-companion-en");
});

test("admin console", async ({ page }) => {
  await page.goto("/");
  test.skip(!(await ensureAdmin(page, "admin@nook.test", "Admin")), "needs DATABASE_URL");
  const st = await page.evaluate(
    async () =>
      (await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "admin@nook.test", password: "password123" }) })).status,
  );
  expect(st).toBe(200);
  await page.goto("/admin");
  await expect(page.getByRole("heading").first()).toBeVisible();
  await shot(page, "admin");
});

test("on a phone", async ({ browser }) => {
  const page = await (await browser.newContext({ locale: "zh-TW", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  await room(page);
  await shot(page, "phone-room");
  await ui(page, (u) => u.getState().openPanel("companion"));
  await shot(page, "phone-companion");
  await ui(page, (u) => u.getState().openPanel("scenes"));
  await shot(page, "phone-scenes");
});
