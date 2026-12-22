import { expect, test, type Page } from "./fixtures";
import { openRoom, settled } from "./helpers";

type N = { __nook: { timer: { getState: () => { status: string; phase: string } } } };
const status = (page: Page) => page.evaluate(() => (window as unknown as N).__nook.timer.getState().status);
const locked = (page: Page) => page.evaluate(() => document.documentElement.dataset.locked ?? null);

/** Pretend the page went to the background and came back after `ms` (a headless page can't really be hidden). */
async function leaveFor(page: Page, ms: number) {
  await page.evaluate(async (ms) => {
    const set = (v: string) => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
    set("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => setTimeout(r, ms));
    set("visible");
    document.dispatchEvent(new Event("visibilitychange"));
  }, ms);
}

test.describe("專注鎖定", () => {
  test("locking starts the focus, leaves only the clock and its bar, turns the room's shortcuts off and asks before closing", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("2"); // 專注 page
    await settled(page);
    await page.getByRole("button", { name: "鎖定專注" }).click();
    expect(await locked(page)).toBe("true");
    expect(await status(page)).toBe("running");
    await expect(page.getByText("已鎖定", { exact: true })).toBeVisible();
    // the rest of the room is gone: the dock, the timer's own controls
    await expect(page.getByRole("button", { name: "鎖定專注" })).toBeHidden();
    await expect(page.getByRole("toolbar", { name: "工具", exact: true })).toBeHidden();
    await expect(page.locator(".nook-widget").first()).toBeHidden(); // the page's widgets too
    // shortcuts are off: Space doesn't pause, s doesn't open a panel
    await page.keyboard.press("Space");
    await page.keyboard.press("s");
    expect(await status(page)).toBe("running");
    await expect(page.locator(".nook-panel")).toHaveCount(0);
    // closing asks first
    const asked = new Promise<string>((r) => page.once("dialog", (d) => (r(d.type()), void d.dismiss())));
    await page.close({ runBeforeUnload: true });
    expect(await asked).toBe("beforeunload");
  });

  test("leaving is noted and on return the room says for how long; a short hold doesn't give up, a full one does", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("2");
    await settled(page);
    await page.getByRole("button", { name: "鎖定專注" }).click();
    await leaveFor(page, 1200);
    await expect(page.getByText(/你離開了/)).toBeVisible();
    await expect(page.getByText("這次專注第 1 次離開")).toBeVisible();
    await expect(page.getByText("· 離開 1 次")).toBeVisible();
    await page.getByRole("button", { name: "回到專注" }).click();
    await expect(page.getByText(/你離開了/)).toHaveCount(0);

    const hold = page.getByRole("button", { name: "按住放棄" });
    const box = (await hold.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1000);
    await page.mouse.up();
    await page.waitForTimeout(2500);
    expect(await locked(page)).toBe("true"); // let go early: still locked
    await page.mouse.down();
    await page.waitForTimeout(3300);
    await page.mouse.up();
    await expect.poll(() => locked(page)).toBe(null);
    expect(await status(page)).toBe("idle");
    await expect(page.getByRole("button", { name: "鎖定專注" })).toBeVisible();
  });

  test("on an iPhone the first lock shows how to lock in for real (引導使用模式), until told not to", async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      hasTouch: true,
      isMobile: true,
      locale: "zh-TW",
    });
    const page = await ctx.newPage();
    await openRoom(page);
    await page.evaluate(() => (window as unknown as { __nook: { prefs: { getState: () => { set: (p: object) => void } } } }).__nook.prefs.getState().set({ mode: "focus" }));
    await settled(page);
    await page.getByRole("button", { name: "鎖定專注" }).click();
    const guide = page.getByRole("dialog", { name: "想真的被鎖在這裡？" });
    await expect(guide).toContainText("引導使用模式");
    await guide.getByRole("button", { name: "不再提示" }).click();
    await expect(guide).toBeHidden();
    // give up, lock again: not shown again
    await page.evaluate(() => (window as unknown as { __nook: { timer: { getState: () => { reset: () => void } } } }).__nook.timer.getState().reset());
    await expect.poll(() => locked(page)).toBe(null);
    await page.getByRole("button", { name: "鎖定專注" }).click();
    await page.waitForTimeout(500);
    await expect(guide).toHaveCount(0);
    await ctx.close();
  });
});

test("an installed app's icon counts a running focus down in minutes, and clears when it stops", async ({ page }) => {
  // a browser tab has no icon: stand in for the badge an installed app (Home Screen, Dock) gets
  await page.addInitScript(() => {
    const w = window as unknown as { badges: (number | null)[] };
    w.badges = [];
    Object.assign(navigator, {
      setAppBadge: async (n?: number) => void w.badges.push(n ?? 0),
      clearAppBadge: async () => void w.badges.push(null),
    });
  });
  await openRoom(page);
  const badges = () => page.evaluate(() => (window as unknown as { badges: (number | null)[] }).badges);
  await page.evaluate(() => (window as unknown as { __nook: { timer: { getState: () => { start: () => void } } } }).__nook.timer.getState().start());
  await expect.poll(async () => (await badges()).at(-1)).toBe(25);
  await page.evaluate(() => (window as unknown as { __nook: { timer: { getState: () => { pause: () => void } } } }).__nook.timer.getState().pause());
  await expect.poll(async () => (await badges()).at(-1)).toBe(null);
});

test("a stopwatch locks too: holding ends it and keeps the time", async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => (window as unknown as { __nook: { timer: { getState: () => { configure: (c: object) => void } } } }).__nook.timer.getState().configure({ mode: "stopwatch" }));
  await page.keyboard.press("2");
  await settled(page);
  await page.getByRole("button", { name: "鎖定專注" }).click();
  expect(await locked(page)).toBe("true");
  expect(await status(page)).toBe("running");
  const hold = page.getByRole("button", { name: "按住結束" });
  await expect(hold).toBeVisible();
  const box = (await hold.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(3300);
  await page.mouse.up();
  await expect.poll(() => locked(page)).toBe(null);
  expect(await status(page)).toBe("idle");
});

test("from the command palette, on a break: locking switches to a focus and locks it", async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => (window as unknown as { __nook: { timer: { getState: () => { setPhase: (p: string) => void } } } }).__nook.timer.getState().setPhase("short"));
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "想做什麼？" }).fill("鎖定");
  await page.getByRole("option", { name: /鎖定專注/ }).click();
  await expect.poll(() => locked(page)).toBe("true");
  expect(await page.evaluate(() => (window as unknown as N).__nook.timer.getState().phase)).toBe("focus");
  expect(await status(page)).toBe("running");
});

test("a reload while locked comes back locked (out of full screen, with the way back); locking again keeps the count", async ({ page }) => {
  await openRoom(page);
  await page.keyboard.press("2");
  await settled(page);
  await page.getByRole("button", { name: "鎖定專注" }).click();
  await leaveFor(page, 600);
  await page.getByRole("button", { name: "回到專注" }).click();
  // locking again (the palette while locked): only back into full screen, the count stays
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "想做什麼？" })).toHaveCount(0); // shortcuts are off while locked
  await page.evaluate(() => (window as unknown as { __nook: { lock: { engage: () => Promise<void> } } }).__nook.lock.engage());
  await expect(page.getByText("· 離開 1 次")).toBeVisible();
  // the page reloads (it asks first; say yes)
  page.on("dialog", (d) => void d.accept());
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __nook?: unknown }).__nook, null, { timeout: 60_000 });
  await expect.poll(() => locked(page)).toBe("true");
  await expect(page.getByText("已鎖定", { exact: true })).toBeVisible();
  expect(await status(page)).toBe("running");
});
