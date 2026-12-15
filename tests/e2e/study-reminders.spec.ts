import { expect, test, type Page } from "@playwright/test";
import type { Server } from "node:http";
import { openRoom, signUp, settled } from "./helpers";
import { lastToolResult, lastUserText, startScriptedModel } from "./scripted-model";

/** Ask the reminder watcher to look now, and wait for the server's answer to come back (a quiet answer shows nothing). */
async function checkReminders(page: import("@playwright/test").Page) {
  const answered = page.waitForResponse((r) => r.url().includes("/api/study/schedules/inbox"));
  await page.evaluate(() => window.dispatchEvent(new Event("nook:reminders-check")));
  await answered;
}

/*
 * Scheduled reminders (B4): off until turned on in 設定 → 帳號 → 定時提醒; a review reminder for
 * mistakes whose spaced-repetition day has come (no model), shown as the companion's bubble with a
 * one-tap 做錯題複習; a cards-only reminder that stays quiet when nothing is 不熟.
 * The development route /api/study/schedules/run fires a reminder "as if N days had passed".
 * Needs the dev server with NOOK_AGENT_TEST_BASE_URL=http://127.0.0.1:3199 and a database.
 */

const PORT = 3199;
const SHOT = process.env.NOOK_SHOTS;
let model: Server;

test.beforeAll(async () => {
  model = await startScriptedModel(PORT, ({ messages }) => {
    if (lastToolResult(messages)) return [{ type: "text", text: "出好了。" }];
    if (lastUserText(messages).includes("考我"))
      return [
        {
          type: "tool_use",
          name: "mcp__nook__make_quiz",
          input: { title: "導數小考", questions: [{ type: "single", prompt: "$x^2$ 的導數是？", choices: ["$x$", "$2x$"], answer: 1, explanation: "冪次法則。" }] },
        },
      ];
    return [{ type: "text", text: "你好。" }];
  });
});
test.afterAll(async () => {
  await new Promise((r) => model?.close(r));
});

async function ready(page: Page) {
  await openRoom(page);
  const email = await signUp(page, "提醒同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await page.reload();
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  await page.evaluate(() =>
    (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() }),
  );
}

const run = (page: Page, kind: string, daysAhead = 0) =>
  page.evaluate(
    async ({ kind, daysAhead }) => (await fetch("/api/study/schedules/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, daysAhead }) })).status,
    { kind, daysAhead },
  );

for (const tag of ["", " @phone"])
  test(`reminders are opt-in, and a due mistake comes back${tag}`, async ({ page }) => {
    test.setTimeout(180_000);
    const p = tag ? "phone-" : "";
    await ready(page);

    // off by default; turned on in settings
    const before = await page.evaluate(async () => (await (await fetch("/api/study/schedules")).json()).schedules as { kind: string; enabled: boolean }[]);
    expect(before.every((s) => !s.enabled)).toBe(true);
    await page
      .getByRole("button", { name: /帳號：/ })
      .first()
      .click();
    const d = page.getByRole("dialog");
    await expect(d.getByText("定時提醒")).toBeVisible({ timeout: 20_000 });
    await d.getByRole("switch", { name: "複習提醒：關" }).click();
    await d.getByRole("switch", { name: "每週計畫檢查：關" }).click();
    await expect(d.getByRole("combobox", { name: "每週計畫檢查：星期幾" })).toBeVisible();
    await d.getByText("定時提醒").scrollIntoViewIfNeeded();
    if (SHOT) await d.screenshot({ path: `${SHOT}/${p}reminders-settings.png` });
    const after = await page.evaluate(async () => (await (await fetch("/api/study/schedules")).json()).schedules as { kind: string; enabled: boolean }[]);
    expect(
      after
        .filter((s) => s.enabled)
        .map((s) => s.kind)
        .sort(),
    ).toEqual(["review_due", "weekly_plan"]);
    await page.keyboard.press("Escape");

    // nothing due, no cards: a review reminder stays quiet
    expect(await run(page, "review_due")).toBe(200);
    await checkReminders(page);
    await expect(page.locator("[data-nudge]")).toHaveCount(0);

    // answer a quiz question wrong → a mistake, due tomorrow
    await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
    const sheet = page.locator("#nook-companion");
    await sheet.getByRole("textbox", { name: "跟夥伴說" }).fill("出題考我");
    await sheet.getByRole("textbox", { name: "跟夥伴說" }).press("Enter");
    const quiz = sheet.locator('[data-yunui="quiz-card"]').last();
    await expect(quiz).toBeVisible({ timeout: 60_000 });
    await quiz.getByRole("radio").nth(0).click();
    await quiz.getByRole("button", { name: "交卷" }).click();
    await expect(quiz.getByText("答對 0 / 1")).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");

    // not due today …
    await run(page, "review_due");
    await checkReminders(page);
    await expect(page.locator("[data-nudge]")).toHaveCount(0);
    // … but two days later it is
    await run(page, "review_due", 2);
    await page.evaluate(() => window.dispatchEvent(new Event("nook:reminders-check")));
    const bubble = page.locator("[data-nudge]");
    await expect(bubble).toContainText("有 1 題錯題到了該複習的時候", { timeout: 20_000 });
    await expect(bubble).toContainText("複習提醒");
    if (SHOT) {
      await settled(page); // the bubble's entrance
      await page.screenshot({ path: `${SHOT}/${p}reminder-bubble.png` });
    }
    // one tap: a review quiz with that question
    await bubble.getByRole("button", { name: "做錯題複習" }).click();
    const viewer = page.getByRole("dialog");
    await expect(viewer.locator('[data-yunui="quiz-card"]')).toContainText("的導數是", { timeout: 20_000 });
    if (SHOT) await viewer.screenshot({ path: `${SHOT}/${p}reminder-quiz.png` });
  });

test("the daily review: one plain line on an empty day (no model), the model's words on a real one (one turn)", async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  const used = () => page.evaluate(async () => (await (await fetch("/api/agent/status")).json()).used as number);
  await page.evaluate(() =>
    fetch("/api/study/schedules", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "daily_review", enabled: true, time: "21:30", timeZone: "Asia/Taipei" }),
    }),
  );
  const bubble = page.locator("[data-nudge]");

  // nothing happened today: an honest line, no model, nothing counted
  const before = await used();
  expect(await run(page, "daily_review")).toBe(200);
  await page.evaluate(() => window.dispatchEvent(new Event("nook:reminders-check")));
  await expect(bubble).toContainText("今天沒有專注紀錄", { timeout: 30_000 });
  await expect(bubble).not.toContainText("0 分鐘");
  expect(await used()).toBe(before);
  if (SHOT) {
    await settled(page);
    await page.screenshot({ path: `${SHOT}/daily-review-empty.png` });
  }
  await bubble.getByRole("button", { name: "收起" }).click();

  // a focus session today (synced like the page does) → the fast model writes, and it's one turn
  await page.evaluate(async () => {
    const now = Date.now();
    const row = {
      id: crypto.randomUUID(),
      phase: "focus",
      startedAt: now - 25 * 60_000,
      endedAt: now,
      durationMs: 25 * 60_000,
      taskId: null,
      subjectId: null,
      roomId: null,
      note: "",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ since: 0, changes: { sessions: [row] } }) });
  });
  expect(await run(page, "daily_review")).toBe(200);
  await page.evaluate(() => window.dispatchEvent(new Event("nook:reminders-check")));
  await expect(bubble).toContainText("每日回顧", { timeout: 30_000 });
  await expect(bubble).not.toContainText("今天沒有專注紀錄");
  expect(await used()).toBe(before + 1);
  if (SHOT) {
    await settled(page);
    await page.screenshot({ path: `${SHOT}/daily-review-bubble.png` });
  }
});
