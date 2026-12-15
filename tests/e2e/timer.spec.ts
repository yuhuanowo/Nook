import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

const seedTimer = (focusMin: number) => () =>
  localStorage.setItem(
    "nook-timer",
    JSON.stringify({
      state: {
        phase: "focus",
        minutes: { focus: focusMin, short: 1, long: 2 },
        roundsBeforeLong: 4,
        round: 0,
        status: "idle",
        endsAt: null,
        remainingMs: focusMin * 60000,
        startedAt: null,
        elapsedBeforePauseMs: 0,
        runningSince: null,
        autoStartBreaks: true,
        autoStartFocus: false,
      },
      version: 1,
    }),
  );
const timer = (page: import("@playwright/test").Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nook-timer") || "{}").state);

test.describe("timer", () => {
  test("a finished focus is recorded, the break starts on its own, stats count it", { tag: "@smoke" }, async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(
        "nook-timer",
        JSON.stringify({
          state: {
            phase: "focus",
            minutes: { focus: 0.1, short: 1, long: 2 },
            roundsBeforeLong: 4,
            round: 0,
            status: "idle",
            endsAt: null,
            remainingMs: 6000,
            startedAt: null,
            elapsedBeforePauseMs: 0,
            runningSince: null,
            autoStartBreaks: true,
            autoStartFocus: false,
          },
          version: 1,
        }),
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

  test("pause, resume, reset and skip do what they say", { tag: "@smoke" }, async ({ page }) => {
    await page.addInitScript(seedTimer(25));
    await openRoom(page);
    await page.keyboard.press("2");
    const bar = page.getByRole("toolbar", { name: "計時" });
    await bar.getByRole("button", { name: "開始" }).click();
    await page.waitForTimeout(1200); // time under test: the timer has to run for a while before it can be paused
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

  test("氛圍 is just the scene and a corner time; ⌘K starts a focus and runs commands", async ({ page }) => {
    await page.addInitScript(seedTimer(25));
    await openRoom(page);
    await page.keyboard.press("3");
    await expect(page.locator(".nook-stage [data-reserve]")).toContainText(/\d{1,2}:\d{2}/);
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "想做什麼？" }).fill("開始專注");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await timer(page)).status).toBe("running");
    await expect(page.locator(".nook-stage [data-reserve]")).toContainText("專注還有");
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "想做什麼？" }).fill("時鐘：轉盤");
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nook-room") || "{}").state?.clockStyle)).toBe("dial");
  });
});
