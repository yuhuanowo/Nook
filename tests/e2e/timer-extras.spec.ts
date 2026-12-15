import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

/** Settings → 計時器: time presets, the end-of-session sound, the round markers; 時鐘: your own greeting. */
type N = {
  __nook: {
    ui: { getState: () => { setSettings: (o: boolean, t?: string) => void } };
    prefs: { getState: () => { set: (p: object) => void; tally: string } };
    bridge: { getState: () => { chimeVoice: string } };
  };
};
const OUT = process.env.NOOK_SHOTS;

test("a time preset fills the lengths, a sound and a marker can be picked, the focus page shows the marker", async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => (window as unknown as N).__nook.ui.getState().setSettings(true, "timer"));
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /52 \/ 17/ }).click();
  await expect(dialog.getByRole("spinbutton", { name: "專注分鐘" })).toHaveValue("52");
  await expect(dialog.getByRole("spinbutton", { name: "短休息分鐘" })).toHaveValue("17");
  await dialog.getByRole("button", { name: /木琴/ }).click();
  expect(await page.evaluate(() => (window as unknown as N).__nook.bridge.getState().chimeVoice)).toBe("marimba");
  await dialog.getByRole("button", { name: "星星" }).click();
  expect(await page.evaluate(() => (window as unknown as N).__nook.prefs.getState().tally)).toBe("star");
  if (OUT) {
    await dialog.getByRole("heading", { name: "時間組合" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/timer-presets.png` });
    await dialog.getByRole("heading", { name: "每一輪的記號" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/timer-sound-tally.png` });
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.evaluate(() => (window as unknown as N).__nook.prefs.getState().set({ mode: "focus" }));
  const markers = page.locator(".nook-stage [role=img][aria-label*='輪'] svg");
  await expect(markers).toHaveCount(4);
  if (OUT) await page.screenshot({ path: `${OUT}/focus-stars.png` });
});

test("your own greeting replaces the automatic one", async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => (window as unknown as N).__nook.prefs.getState().set({ showGreeting: true, greetingText: "今天也一起加油" }));
  await expect(page.getByText("今天也一起加油")).toBeVisible();
  await page.evaluate(() => (window as unknown as N).__nook.ui.getState().setSettings(true, "clock"));
  await expect(page.getByRole("textbox", { name: "自己的問候語" })).toHaveValue("今天也一起加油");
});
