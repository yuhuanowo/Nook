import { expect, test, type Page } from "@playwright/test";
import { openRoom, settled } from "./helpers";

/** Generated backdrops (gradient:<id>): drawn live, readable behind the clock, still when asked. */
type N = { __nook: { bridge: { getState: () => { setScene: (id: string) => void; setScenePrefs: (p: object) => void; sceneId: string } } } };
const setScene = (page: Page, id: string) => page.evaluate((id) => (window as unknown as N).__nook.bridge.getState().setScene(id), id);
const OUT = process.env.NOOK_SHOTS;

test("every generated backdrop draws, and tells the room how bright it is", async ({ page }) => {
  await openRoom(page);
  for (const id of ["thermal", "lava", "dusk", "aurora", "cotton", "nightfog", "deepsea", "accent", "flow-thermal", "flow-cotton", "flow-deepsea", "flow-accent"]) {
    await setScene(page, `gradient:${id}`);
    const stage = page.getByRole("img", { name: /^場景：/ });
    await expect(stage).toBeVisible();
    // WebGL is there: the canvas fades in over the still CSS picture
    await expect(stage.locator("canvas")).toHaveCSS("opacity", "1");
    const bright = await page.evaluate(() => Number(getComputedStyle(document.documentElement).getPropertyValue("--scene-bright")));
    expect(bright).toBeGreaterThan(0);
    expect(bright).toBeLessThanOrEqual(1);
    await settled(page);
    if (OUT) await page.screenshot({ path: `${OUT}/gradient-${id}.png` });
  }
});

test("the scene panel lists them, 隨機 changes the scene, and 會動 off keeps it still", async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (p: string) => void } } } }).__nook.ui.getState().openPanel("scenes"));
  const panel = page.getByRole("heading", { name: "場景" }).locator("xpath=ancestor::div[3]");
  await expect(page.getByText("柔光", { exact: true })).toBeVisible();
  await expect(page.getByText("流動", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /熔岩燈/ }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as N).__nook.bridge.getState().sceneId)).toBe("gradient:lava");
  if (OUT) await page.screenshot({ path: `${OUT}/gradient-panel.png` });
  await page.getByRole("button", { name: "隨機" }).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as N).__nook.bridge.getState().sceneId)).not.toBe("gradient:lava");
  void panel;

  // motion off: two frames a moment apart are the same picture
  await setScene(page, "gradient:thermal");
  await page.evaluate(() => (window as unknown as N).__nook.bridge.getState().setScenePrefs({ sceneMotion: false }));
  await settled(page);
  const grab = () => page.evaluate(() => (document.querySelector("[aria-label='場景：熱感'] canvas") as HTMLCanvasElement).toDataURL().length);
  const a = await grab();
  await page.waitForTimeout(600); // time under test: a moment later a still scene must not have changed
  expect(await grab()).toBe(a);
});

test("each page keeps its own scene when asked", async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => (window as unknown as N).__nook.bridge.getState().setScenePrefs({ scenePerPage: true, pageScenes: {} }));
  await setScene(page, "gradient:aurora");
  await page.keyboard.press("2");
  await setScene(page, "gradient:dusk");
  await page.keyboard.press("1");
  await expect.poll(() => page.evaluate(() => (window as unknown as N).__nook.bridge.getState().sceneId)).toBe("gradient:aurora");
  await page.keyboard.press("2");
  await expect.poll(() => page.evaluate(() => (window as unknown as N).__nook.bridge.getState().sceneId)).toBe("gradient:dusk");
});

test("StandBy on a pale backdrop by day (dark type) and at night (no red screen)", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-12T12:30:00+08:00"));
  await openRoom(page);
  await setScene(page, "gradient:cotton");
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.ink)).toBe("dark");
  await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
  await settled(page);
  if (OUT) await page.screenshot({ path: `${OUT}/gradient-cotton-day-idle.png` });

  await page.clock.setFixedTime(new Date("2026-12-12T23:30:00+08:00"));
  await page.reload();
  await openRoom(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.ink ?? "")).toBe("");
  await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
  // the night red screen was removed: nothing tints the room at night
  expect(await page.evaluate(() => document.documentElement.dataset.night ?? null)).toBeNull();
  await expect(page.locator(".nook-night, .nook-night-grey")).toHaveCount(0);
  await settled(page);
  if (OUT) await page.screenshot({ path: `${OUT}/gradient-cotton-night-idle.png` });
});

test("a generated backdrop on a phone @phone", async ({ page }) => {
  await openRoom(page);
  await setScene(page, "gradient:aurora");
  await expect(page.getByRole("img", { name: "場景：極光" }).locator("canvas")).toHaveCSS("opacity", "1");
  await settled(page);
  if (OUT) await page.screenshot({ path: `${OUT}/gradient-phone.png` });
});
