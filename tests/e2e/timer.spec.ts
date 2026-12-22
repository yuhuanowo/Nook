import { expect, test } from "./fixtures";
import { openRoom } from "./helpers";

/**
 * Minutes passed with no input: the room has gone idle and hides its controls, as it should. Someone at the desk
 * moves the mouse before reaching for a button; so does the test. (Clicking straight away only worked while the
 * 600 ms hide transition, in real time, hadn't finished: on a busy run it had, and the button was gone.)
 */
const wake = async (page: import("@playwright/test").Page) => {
  await page.mouse.move(40, 40);
  await page.mouse.move(720, 450);
  await expect(page.locator("html")).toHaveAttribute("data-idle", "false");
};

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
    // how it went: distracted, kept on the record at once (and pressed again it's taken back)
    const rate = page.locator(".nook-pill").getByRole("group", { name: "這段專注得怎麼樣" });
    await rate.getByRole("button", { name: "很專注" }).click();
    await rate.getByRole("button", { name: "分心了" }).click();
    await expect(rate.getByRole("button", { name: "分心了" })).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const req = indexedDB.open("nook");
          const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
          return new Promise<unknown>((r) => {
            const q = db.transaction("sessions").objectStore("sessions").getAll();
            q.onsuccess = () => r(q.result.map((x: { rating?: number }) => x.rating ?? null));
          });
        }),
      )
      .toEqual([1]);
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
    // and the day's records show it
    await expect(page.getByRole("dialog").getByRole("list", { name: /的專注紀錄$/ })).toContainText("分心了");
  });

  test("a focus stopped midway and a stopwatch count in minutes, not as pomodoros", { tag: "@smoke" }, async ({ page }) => {
    // the page's clock runs fast here: 10 focused minutes take no real time
    await page.clock.install();
    await openRoom(page);
    await page.keyboard.press("2");
    const controls = page.getByRole("toolbar", { name: "計時" });
    await controls.getByRole("button", { name: "開始" }).click();
    await page.clock.fastForward("10:00");
    await wake(page);
    await controls.getByRole("button", { name: "重設" }).click();
    // stopwatch: counts up past the hour
    await page.getByRole("button", { name: "正計時", exact: true }).click();
    await controls.getByRole("button", { name: "開始" }).click();
    await page.clock.fastForward("01:05:00");
    await expect(page.getByRole("timer")).toHaveAccessibleName(/^1:05:0\d$/);
    await controls.getByRole("button", { name: "停止並記下" }).click();
    const rows = await page.evaluate(async () => {
      const req = indexedDB.open("nook");
      const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
      return new Promise<{ durationMs: number; pomodoro: boolean }[]>((r) => {
        const q = db.transaction("sessions").objectStore("sessions").getAll();
        q.onsuccess = () => r(q.result.map((x: { durationMs: number; pomodoro: boolean }) => ({ durationMs: Math.round(x.durationMs / 60_000), pomodoro: x.pomodoro })));
      });
    });
    expect(rows.sort((a, b) => a.durationMs - b.durationMs)).toEqual([
      { durationMs: 10, pomodoro: false },
      { durationMs: 65, pomodoro: false },
    ]);
    // stats: 75 minutes today, no pomodoro
    await page.keyboard.press(",");
    await page.getByRole("dialog").getByText("統計", { exact: true }).first().click();
    await expect(page.getByRole("dialog").getByText("1 小時 15 分").first()).toBeVisible();
    await expect(page.getByRole("dialog").getByText("0 顆")).toBeVisible();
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

test("每天的紀錄: add a forgotten session, correct it, delete it", async ({ page }) => {
  await openRoom(page);
  await page.keyboard.press(",");
  const d = page.getByRole("dialog");
  await d.getByText("統計", { exact: true }).first().click();
  const list = d.getByRole("list", { name: /的專注紀錄$/ });
  await expect(list).toContainText("這天沒有專注紀錄");
  // yesterday, 19:00–20:30
  await d.getByRole("button", { name: "前一天" }).click();
  await d.getByRole("button", { name: "補登一段" }).click();
  await d.getByLabel("開始時間").fill("19:00");
  await d.getByLabel("結束時間").fill("20:30");
  await d.getByLabel("這段讀了什麼").fill("微積分習題");
  await d.getByRole("button", { name: "儲存" }).click();
  await expect(list).toContainText("19:00–20:30");
  await expect(list).toContainText("補登");
  await expect(d.getByText("1 小時 30 分").first()).toBeVisible();
  // the end was later than that: 21:00
  await d.getByRole("button", { name: "修改 19:00 那段" }).click();
  await d.getByLabel("結束時間").fill("21:00");
  await d.getByRole("button", { name: "儲存" }).click();
  await expect(list).toContainText("19:00–21:00");
  // an end before the start is refused, in words
  await d.getByRole("button", { name: "修改 19:00 那段" }).click();
  await d.getByLabel("結束時間").fill("18:00");
  await d.getByRole("button", { name: "儲存" }).click();
  await expect(d.getByText("結束要晚於開始。")).toBeVisible();
  await d.getByRole("button", { name: "取消" }).click();
  // and gone
  await d.getByRole("button", { name: "刪除 19:00 那段" }).click();
  await d.getByRole("button", { name: "刪除", exact: true }).click();
  await expect(list).toContainText("這天沒有專注紀錄");
});

test("週 / 月: a period's totals and chart, going back a period, the month as a calendar, the hours, and the breaks of a day", async ({ page }) => {
  // a fixed Wednesday afternoon: 2026-12-16 15:00 (the week is Mon 14 – Sun 20)
  await page.clock.install({ time: new Date(2026, 11, 16, 15, 0) });
  await page.addInitScript(() => localStorage.setItem("nook-room", JSON.stringify({ state: { dayStartHour: 4 }, version: 0 })));
  await openRoom(page);
  await page.keyboard.press(",");
  const d = page.getByRole("dialog");
  await d.getByText("統計", { exact: true }).first().click();
  const list = d.getByRole("list", { name: /的專注紀錄$/ });
  // two stretches today with half an hour between
  for (const [start, end] of [
    ["09:00", "10:00"],
    ["10:30", "11:00"],
  ]) {
    await d.getByRole("button", { name: "補登一段" }).click();
    await d.getByLabel("開始時間").fill(start);
    await d.getByLabel("結束時間").fill(end);
    await d.getByRole("button", { name: "儲存" }).click();
    await expect(list).toContainText(`${start}–${end}`);
  }
  await expect(list.getByLabel("休息 10:00 到 10:30，30 分")).toBeVisible();

  await expect(d.getByText("1 / 3 天")).toBeVisible();
  await expect(d.getByText("最常在 09 點", { exact: true })).toBeVisible();
  await expect(d.getByText("新開始").first()).toBeVisible();
  // last week: nothing, and back
  await d.getByRole("button", { name: "上一週" }).click();
  await expect(d.getByText("12/7 – 12/13").first()).toBeVisible();
  await expect(d.getByText("0 / 7 天")).toBeVisible();
  await d.getByRole("button", { name: "回到這週" }).click();
  await expect(d.getByText("1 / 3 天")).toBeVisible();
  // the month: a calendar of it, and the month before by name
  await d.getByRole("button", { name: "月", exact: true }).click();
  await expect(d.getByText("1 / 16 天")).toBeVisible();
  await expect(d.getByLabel("這個月的月曆，每天專注分鐘")).toBeVisible();
  await d.getByRole("button", { name: "上個月" }).click();
  await expect(d.getByText("2026 年 11 月").first()).toBeVisible();
  if (process.env.NOOK_SHOTS) {
    await d.getByRole("button", { name: "回到這個月" }).click();
    await d.getByLabel("這個月的月曆，每天專注分鐘").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.NOOK_SHOTS}/stats-period.png` });
    await d.getByRole("button", { name: "週", exact: true }).click();
    await expect(d.getByRole("button", { name: "週", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(d.getByRole("button", { name: "月", exact: true })).toHaveAttribute("aria-pressed", "false");
    await d.getByText("一天中的時段").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.NOOK_SHOTS}/stats-week.png` });
  }
});

test("a forgotten stopwatch asks 還在讀嗎？, and with no answer stops at the last sign of you", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 16, 13, 0) });
  await openRoom(page);
  await page.keyboard.press("2");
  const controls = page.getByRole("toolbar", { name: "計時" });
  await page.getByRole("button", { name: "正計時", exact: true }).click();
  const minutes = () =>
    page.evaluate(async () => {
      const req = indexedDB.open("nook");
      const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
      return new Promise<number[]>((r) => {
        const q = db.transaction("sessions").objectStore("sessions").getAll();
        q.onsuccess = () => r(q.result.map((x: { durationMs: number }) => Math.round(x.durationMs / 60_000)).sort((a: number, b: number) => a - b));
      });
    });

  // studied half an hour (a key at 13:30), then walked away
  await controls.getByRole("button", { name: "開始" }).click();
  await page.clock.fastForward("30:00");
  await page.keyboard.press("Shift");
  await page.clock.fastForward("02:01:00");
  const ask = page.getByRole("dialog", { name: "還在讀嗎？" });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText("最後一次是 13:30");
  await ask.getByRole("button", { name: "停在 13:30" }).click();
  await expect(ask).toBeHidden();
  await expect.poll(minutes).toEqual([30]);

  // again, and this time no answer at all: it stops itself at the last key (45 minutes in)
  await controls.getByRole("button", { name: "開始" }).click();
  await page.clock.fastForward("45:00");
  await page.keyboard.press("Shift");
  await page.clock.fastForward("02:01:00");
  await expect(ask).toBeVisible();
  await page.clock.fastForward("11:00");
  await expect(ask).toBeHidden();
  await expect.poll(minutes).toEqual([30, 45]);
  // back: it says what happened
  await page.mouse.click(5, 450);
  await expect(page.getByText(/碼錶在 \d\d:\d\d 停下了/)).toBeVisible();
});

test("leaving the page during a focus is counted (and with 離開多久就暫停 set, pauses it)", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 16, 14, 0) });
  await openRoom(page);
  // the page "goes away" and comes back (another tab, a locked phone)
  const visible = (v: boolean) =>
    page.evaluate((on) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (on ? "visible" : "hidden") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, v);
  await page.keyboard.press("2");
  const controls = page.getByRole("toolbar", { name: "計時" });
  await controls.getByRole("button", { name: "開始" }).click();
  await page.clock.fastForward("05:00");
  await visible(false);
  await page.clock.fastForward("00:40");
  await visible(true);
  await visible(false);
  await page.clock.fastForward("00:20");
  await visible(true);
  await page.clock.fastForward("05:00");
  await wake(page);
  await controls.getByRole("button", { name: "重設" }).click();
  await expect(page.getByText("這段專注離開了 2 次，共 1 分 0 秒")).toBeVisible();
  const kept = await page.evaluate(async () => {
    const req = indexedDB.open("nook");
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    return new Promise<{ leaves?: number; awayMs?: number }[]>((r) => {
      const q = db.transaction("sessions").objectStore("sessions").getAll();
      q.onsuccess = () => r(q.result.map((x: { leaves?: number; awayMs?: number }) => ({ leaves: x.leaves, awayMs: x.awayMs })));
    });
  });
  // to the second (driving the page takes a few milliseconds of its clock)
  expect(kept.map((k) => ({ leaves: k.leaves, awaySec: Math.round((k.awayMs ?? 0) / 1000) }))).toEqual([{ leaves: 2, awaySec: 60 }]);

  // pause after 30 s away
  await page.evaluate(() => (window as unknown as { __nook: { prefs: { getState: () => { set: (p: object) => void } } } }).__nook.prefs.getState().set({ awayPauseSec: 30 }));
  await controls.getByRole("button", { name: "開始" }).click();
  await visible(false);
  await page.clock.fastForward("00:31");
  await visible(true);
  await expect(page.getByText("離開太久，已經先暫停了")).toBeVisible();
  await expect(controls.getByRole("button", { name: "繼續" })).toBeVisible();
});

test("rest days keep a streak, and achievements show what is earned and how far the rest are", async ({ page }) => {
  // Wednesday 2026-12-16; studied Sat 12, Sun 13, Tue 15 and today, not Monday 14
  await page.clock.install({ time: new Date(2026, 11, 16, 15, 0) });
  await page.addInitScript(() => localStorage.setItem("nook-room", JSON.stringify({ state: { dayStartHour: 0 }, version: 0 })));
  await openRoom(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __nook: { db: { createSession: (s: object) => Promise<unknown> } } }).__nook.db;
    for (const d of [12, 13, 15, 16]) {
      const end = new Date(2026, 11, d, d === 16 ? 6 : 10, 30).getTime();
      await db.createSession({ phase: "focus", startedAt: end - 25 * 60_000, endedAt: end, durationMs: 25 * 60_000, pomodoro: true, taskId: null, subjectId: null, roomId: null, note: "" });
    }
  });
  await page.keyboard.press(",");
  const d = page.getByRole("dialog");
  await d.getByText("統計", { exact: true }).first().click();
  const streakCard = d
    .locator("div")
    .filter({ hasText: /^連續天數\s*\d+ 天$/ })
    .last();
  await expect(streakCard).toContainText("2 天");
  await d.getByRole("combobox", { name: "每週休息日" }).click();
  await page.getByRole("option", { name: "1 天" }).click();
  await expect(streakCard).toContainText("4 天");
  // everywhere at once, not only here: the dock's flame too
  await expect(page.locator('[aria-label="已連續 4 天專注"]')).toBeAttached(); // behind the dialog: not in the a11y tree now
  const badges = d.getByRole("list", { name: "成就" });
  await expect(badges.getByRole("listitem", { name: "第一步：達成" })).toBeVisible();
  await expect(badges.getByRole("listitem", { name: "早起：達成" })).toBeVisible(); // today's began at 06:05
  await expect(badges.getByRole("listitem", { name: "一週不斷：2 / 7" })).toBeVisible();
  await expect(d.getByText(/已達成 \d+ \/ 12/)).toBeVisible();
});

test("a subject's weekly goal: set in 統計, this week's minutes against it", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 16, 15, 0) });
  await page.addInitScript(() => localStorage.setItem("nook-room", JSON.stringify({ state: { dayStartHour: 0 }, version: 0 })));
  await openRoom(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __nook: { db: { createSubject: (n: string, c: string) => Promise<{ id: string }>; createSession: (s: object) => Promise<unknown> } } }).__nook.db;
    const math = await db.createSubject("微積分", "#4c7ef3");
    const end = new Date(2026, 11, 15, 10, 0).getTime();
    await db.createSession({ phase: "focus", startedAt: end - 25 * 60_000, endedAt: end, durationMs: 25 * 60_000, pomodoro: true, taskId: null, subjectId: math.id, roomId: null, note: "" });
  });
  await page.keyboard.press(",");
  const d = page.getByRole("dialog");
  await d.getByText("統計", { exact: true }).first().click();
  const goals = d.getByRole("list", { name: "各科本週目標" });
  await expect(goals).toContainText("微積分");
  await expect(goals).toContainText("25 分");
  await goals.getByLabel("微積分 每週目標（小時）").fill("2");
  await goals.getByLabel("微積分 每週目標（小時）").press("Enter");
  await expect(goals).toContainText("25 分 / 2 小時 0 分");
  await expect(goals.getByRole("progressbar", { name: "微積分 本週進度" })).toBeVisible();
  // kept
  await page.reload();
  await openRoom(page);
  await page.keyboard.press(",");
  await page.getByRole("dialog").getByText("統計", { exact: true }).first().click();
  await expect(page.getByRole("dialog").getByRole("list", { name: "各科本週目標" })).toContainText("25 分 / 2 小時 0 分");
});

test("the plain reminder: at the hour set, today's goal not reached, once a day", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 16, 19, 59) });
  await page.addInitScript(() => localStorage.setItem("nook-room", JSON.stringify({ state: { dayStartHour: 0 }, version: 0 })));
  await openRoom(page);
  await page.keyboard.press(",");
  const d = page.getByRole("dialog");
  await d.getByText("統計", { exact: true }).first().click();
  await d.getByRole("combobox", { name: "提醒我" }).click();
  await page.getByRole("option", { name: "20:00" }).click();
  await page.keyboard.press("Escape");
  await page.clock.fastForward("02:00");
  await expect(page.getByText("今天還沒讀書")).toBeVisible();
  // said once today: a reload doesn't say it again
  await page.reload();
  await openRoom(page);
  await page.clock.fastForward("02:00");
  await expect(page.getByText("今天還沒讀書")).toHaveCount(0);
});

test("picture-in-picture draws the room: the scene softened behind the clock, and it changes with the timer", async ({ page }) => {
  await openRoom(page);
  type P = { __nook: { pipFrame: (w?: number, h?: number) => string; timer: { getState: () => { start: () => void; pause: () => void } } } };
  // how many colours the backdrop has (the top-right corner, away from the text): the plain fallback gradient
  // measures about 20, the softened scene about 800
  const look = (start: boolean) =>
    page.evaluate(async (start) => {
      const n = (window as unknown as P).__nook;
      if (start) n.timer.getState().start();
      else n.timer.getState().pause();
      await new Promise((r) => setTimeout(r, 300));
      const img = new Image();
      img.src = n.pipFrame(480, 270);
      await img.decode();
      const c = document.createElement("canvas");
      c.width = 480;
      c.height = 270;
      const x = c.getContext("2d")!;
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, 480, 270).data;
      const colours = new Set<number>();
      for (let y = 0; y < 60; y++)
        for (let xx = 300; xx < 480; xx++) {
          const i = (y * 480 + xx) * 4;
          colours.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
        }
      return { colours: colours.size, url: img.src };
    }, start);
  await expect.poll(async () => (await look(true)).colours, { timeout: 10_000 }).toBeGreaterThan(200);
  const running = await look(true);
  const paused = await look(false);
  expect(paused.url).not.toBe(running.url); // the label says paused, the clock dims
});
