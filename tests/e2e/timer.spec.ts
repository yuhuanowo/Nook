import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

const seedTimer = (focusMin: number) => () =>
  localStorage.setItem(
    "nook-timer",
    JSON.stringify({ state: { phase: "focus", minutes: { focus: focusMin, short: 1, long: 2 }, roundsBeforeLong: 4, round: 0, status: "idle", endsAt: null, remainingMs: focusMin * 60000, startedAt: null, elapsedBeforePauseMs: 0, runningSince: null, autoStartBreaks: true, autoStartFocus: false }, version: 1 }),
  );
const timer = (page: import("@playwright/test").Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nook-timer") || "{}").state);

test.describe("timer", () => {
  test("a finished focus is recorded, the break starts on its own, stats count it", async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(
        "nook-timer",
        JSON.stringify({ state: { phase: "focus", minutes: { focus: 0.1, short: 1, long: 2 }, roundsBeforeLong: 4, round: 0, status: "idle", endsAt: null, remainingMs: 6000, startedAt: null, elapsedBeforePauseMs: 0, runningSince: null, autoStartBreaks: true, autoStartFocus: false }, version: 1 }),
      );
    });
    await openRoom(page);
    await page.keyboard.press("2");
    await page.getByRole("toolbar", { name: "計時" }).getByRole("button", { name: "開始" }).click();
    await expect.poll(async () => (await timer(page)).phase, { timeout: 15_000 }).toBe("short");
    expect((await timer(page)).status).toBe("running");
    await expect(page.locator(".nook-pill")).toBeVisible();
    // the session is in the local database
    const sessions = await page.evaluate(async () => {
      const req = indexedDB.open("nook");
      const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
      return new Promise<number>((r) => {
        const q = db.transaction("sessions").objectStore("sessions").count();
        q.onsuccess = () => r(q.result);
      });
    });
    expect(sessions).toBeGreaterThan(0);
    // and stats show today's pomodoro
    await page.keyboard.press(",");
    await page.getByRole("dialog").getByText("統計", { exact: true }).first().click();
    await expect(page.getByRole("dialog").getByText("1 顆")).toBeVisible();
  });

  test("pause, resume, reset and skip do what they say", async ({ page }) => {
    await page.addInitScript(seedTimer(25));
    await openRoom(page);
    await page.keyboard.press("2");
    const bar = page.getByRole("toolbar", { name: "計時" });
    await bar.getByRole("button", { name: "開始" }).click();
    await page.waitForTimeout(1200);
    await bar.getByRole("button", { name: "暫停" }).click();
    const paused = await timer(page);
    expect(paused.status).toBe("paused");
    expect(paused.remainingMs).toBeLessThan(25 * 60000);
    await bar.getByRole("button", { name: "繼續" }).click();
    expect((await timer(page)).status).toBe("running");
    await bar.getByRole("button", { name: "重設" }).click();
    const reset = await timer(page);
    expect(reset.status).toBe("idle");
    expect(reset.remainingMs).toBe(25 * 60000);
    await bar.getByRole("button", { name: "跳過這段" }).click();
    expect((await timer(page)).phase).toBe("short");
  });

  test("ambient mode starts a focus from its card; ⌘K runs commands", async ({ page }) => {
    await page.addInitScript(seedTimer(25));
    await openRoom(page);
    await page.keyboard.press("3");
    await page.getByRole("button", { name: "開始專注" }).click();
    expect((await timer(page)).status).toBe("running");
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "想做什麼？" }).fill("時鐘：轉盤");
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nook-room") || "{}").state?.clockStyle)).toBe("dial");
  });
  test("ambient card: stays on screen beside an open panel, drags, remembers, says what its button does", async ({ page }) => {
    await page.addInitScript(seedTimer(25));
    await openRoom(page);
    await page.keyboard.press("3");
    const card = page.locator(".nook-ambient");
    await expect(card).toBeVisible();
    const inView = async () => {
      const b = (await card.boundingBox())!;
      const vw = page.viewportSize()!;
      return b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width && b.y + b.height <= vw.height;
    };
    // opening a tool panel used to shove the card half off the right edge
    await page.getByRole("button", { name: "音樂" }).first().click();
    await page.waitForTimeout(600);
    expect(await inView()).toBe(true);
    await page.keyboard.press("Escape");

    // drag it by its body to the lower middle
    const b = (await card.boundingBox())!;
    await page.mouse.move(b.x + 30, b.y + 20);
    await page.mouse.down();
    await page.mouse.move(500, 420, { steps: 8 });
    await page.mouse.up();
    const moved = (await card.boundingBox())!;
    expect(Math.abs(moved.x - (500 - 30))).toBeLessThan(4);
    expect(Math.abs(moved.y - (420 - 20))).toBeLessThan(4);
    await page.reload();
    await expect(card).toBeVisible();
    const after = (await card.boundingBox())!;
    expect(Math.abs(after.x - moved.x)).toBeLessThan(4);

    // dragged past the edge it stays on screen
    await page.mouse.move(after.x + 30, after.y + 20);
    await page.mouse.down();
    await page.mouse.move(5000, 5000, { steps: 4 });
    await page.mouse.up();
    expect(await inView()).toBe(true);

    // double-click puts it back in the corner
    await card.locator("p").first().dblclick();
    const home = (await card.boundingBox())!;
    expect(home.x + home.width).toBeGreaterThan(page.viewportSize()!.width - 60);
    expect(home.y).toBeLessThan(140);

    // the button says what it does: after a focus it starts the break, paused it continues it
    await card.getByRole("button", { name: "開始專注" }).click();
    await card.getByRole("button", { name: "跳過這段" }).click();
    await expect(card.getByText("接下來短休息")).toBeVisible();
    await card.getByRole("button", { name: "開始短休息" }).click();
    expect((await timer(page)).phase).toBe("short");
    await card.getByRole("button", { name: "暫停" }).click();
    await expect(card.getByRole("button", { name: "繼續短休息" })).toBeVisible();
    await expect(card.getByText("短休息暫停中")).toBeVisible();
  });
});
