import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

const bottoms = (page: import("@playwright/test").Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".nook-stage [role=timer] .nook-digit")]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.left > 0 && r.left < innerWidth)
      .map((r) => Math.round(r.bottom)),
  );

test.describe("clock", () => {
  test("every digit sits on one line, in every font, on the clock and the timer", async ({ page }) => {
    await openRoom(page);
    for (const font of ["Pixelify", "Courier", "Sono", "Geist"]) {
      await page.getByRole("button", { name: "時鐘字體" }).click();
      await page.getByRole("menuitemradio", { name: new RegExp(font) }).click();
      // wait out the entrance / font swap until all six digits are on screen
      await expect
        .poll(async () => (await bottoms(page)).length, {
          message: `${font} — ${await page.evaluate(() => `strip ${getComputedStyle(document.querySelector(".nook-clock-strip")!).transform} style ${JSON.parse(localStorage.getItem("nook-room") || "{}").state?.clockStyle} vw ${innerWidth} stage ${getComputedStyle(document.querySelector(".nook-stage")!).translate} panel ${document.documentElement.dataset.panel} player ${document.documentElement.dataset.player}`)}`,
        })
        .toBe(6);
      await page.waitForTimeout(300);
      const b = await bottoms(page);
      expect(new Set(b).size, `${font} digits misaligned: ${b}`).toBe(1);
    }
    await page.keyboard.press("2");
    await page.waitForTimeout(800);
    const t = await bottoms(page);
    expect(new Set(t).size, `timer digits misaligned: ${t}`).toBe(1);
  });

  test("idle: seconds become a quiet '- -' level with the colon", async ({ page }) => {
    await openRoom(page);
    await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
    await page.waitForTimeout(1400);
    const m = await page.evaluate(() => {
      const face = [...document.querySelectorAll(".nook-stage [role=timer]")].find((e) => {
        const r = e.getBoundingClientRect();
        return r.right > 0 && r.left < innerWidth;
      })!;
      const colon = face.querySelector(".nook-colon")!.getBoundingClientRect();
      const dash = face.querySelector(".nook-secs-rest i")!.getBoundingClientRect();
      const digits = getComputedStyle(face.querySelector(".nook-secs > .nook-roll")!).opacity;
      const rest = getComputedStyle(face.querySelector(".nook-secs-rest")!).opacity;
      return { colon: colon.top + colon.height / 2, dash: dash.top + dash.height / 2, digits, rest };
    });
    expect(Math.abs(m.colon - m.dash)).toBeLessThan(5);
    expect(Number(m.digits)).toBe(0);
    expect(Number(m.rest)).toBeGreaterThan(0.3);
  });

  test("idle with a greeting and a running timer: nothing above the clock overlaps", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => {
      const r = JSON.parse(localStorage.getItem("nook-room") || '{"state":{},"version":5}');
      r.state.showGreeting = true;
      localStorage.setItem("nook-room", JSON.stringify(r));
    });
    await openRoom(page);
    await page.keyboard.press("2");
    await page.keyboard.press(" ");
    await page.keyboard.press("1");
    await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
    await page.waitForTimeout(900);
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll(".nook-home .on-scene p, .nook-home .on-scene li")]
        .filter((e) => Number(getComputedStyle(e).opacity) > 0.05 && e.getBoundingClientRect().height > 0)
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { t: r.top, b: r.bottom, text: e.textContent };
        }),
    );
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const c = boxes[j];
        expect(a.b <= c.t + 1 || c.b <= a.t + 1, `"${a.text}" overlaps "${c.text}"`).toBe(true);
      }
  });

  test("the date shows above the clock, awake and idle", async ({ page }) => {
    await openRoom(page);
    // the room's own date line, not the HTML first paint's (gone a moment after load)
    const op = () => page.locator(".nook-dateline:not(#boot-paint *)").evaluate((e) => Number(getComputedStyle(e).opacity));
    expect(await op()).toBeGreaterThan(0.5);
    await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
    await page.waitForTimeout(900);
    expect(await op()).toBe(1);
  });

  test("styles cycle with the arrows and every style draws a clock", async ({ page }) => {
    await openRoom(page);
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(900);
      const visible = await page.evaluate(
        () =>
          [...document.querySelectorAll(".nook-stage [role=timer], .nook-stage svg[role=img]")].filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.left >= 0 && r.right <= innerWidth;
          }).length,
      );
      expect(visible, `style #${i + 1}`).toBeGreaterThan(0);
    }
  });
});

test("the accent you pick colours the clock over a scene; 跟著場景的光 uses the scene's light instead", async ({ page }) => {
  await openRoom(page);
  type W = { __nook: { prefs: { getState: () => { set: (p: object) => void } } } };
  const hours = () =>
    page
      .locator(".nook-hours")
      .first()
      .evaluate((e) => getComputedStyle(e).getPropertyValue("color"));
  const set = (p: object) => page.evaluate((p) => (window as unknown as W).__nook.prefs.getState().set(p), p);
  await set({ accent: "blue", sceneAccent: false });
  await page.waitForTimeout(2000);
  const blue = await hours();
  await set({ accent: "green", sceneAccent: false });
  await page.waitForTimeout(2000);
  const green = await hours();
  expect(green).not.toBe(blue);
  await set({ sceneAccent: true });
  await page.waitForTimeout(2000);
  const scene = await hours();
  expect(scene).not.toBe(green);
  // the same light whatever the accent
  await set({ accent: "blue" });
  await page.waitForTimeout(2000);
  expect(await hours()).toBe(scene);
});
