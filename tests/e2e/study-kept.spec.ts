import { expect, test, type Page } from "@playwright/test";
import type { Server } from "node:http";
import { openRoom, signUp } from "./helpers";
import { lastToolResult, lastUserText, startScriptedModel } from "./scripted-model";

/*
 * What the student keeps (B2), driven by the scripted model so it runs without a key:
 * a note and a study pack saved from the thread, an interactive quiz graded on the server with
 * the wrong answer going to 錯題本, flashcards into the 單字卡 widget (with undo), the folder's
 * tabs, the viewer, Markdown export and the print page.
 * Needs the dev server with NOOK_AGENT_TEST_BASE_URL=http://127.0.0.1:3199 and a database.
 */

const PORT = 3199;
const SHOT = process.env.NOOK_SHOTS;
let model: Server;

const PACK = `## 一、極限\n\n- 定義：$\\lim_{x\\to a} f(x) = L$\n- 夾擠定理\n\n## 二、導數\n\n| 函數 | 導數 |\n| --- | --- |\n| $x^n$ | $nx^{n-1}$ |\n| $\\sin x$ | $\\cos x$ |\n\n> 常見錯誤：連鎖律忘了乘內層的導數。`;

test.beforeAll(async () => {
  model = await startScriptedModel(PORT, ({ messages }) => {
    const result = lastToolResult(messages);
    if (result) return [{ type: "text", text: result.includes("saved") ? "存好了。" : result.includes("added") ? "加好了。" : "好了。" }];
    const text = lastUserText(messages);
    if (text.includes("做筆記"))
      return [
        {
          type: "tool_use",
          name: "mcp__nook__save_note",
          input: { title: "導數重點", markdown: "# 導數\n\n- 乘法規則：$(fg)' = f'g + fg'$\n- 連鎖律：$(f(g(x)))' = f'(g(x))\\,g'(x)$", sources: [{ name: "text-notes.pdf", page: 2 }] },
        },
      ];
    if (text.includes("複習包")) return [{ type: "tool_use", name: "mcp__nook__save_pack", input: { title: "微積分期中複習包", markdown: PACK, sources: [{ name: "text-notes.pdf", page: 1 }] } }];
    if (text.includes("考我"))
      return [
        {
          type: "tool_use",
          name: "mcp__nook__make_quiz",
          input: {
            title: "導數小考",
            questions: [
              { type: "single", prompt: "$x^2$ 的導數是？", choices: ["$x$", "$2x$", "$x^3/3$"], answer: 1, explanation: "冪次法則：$nx^{n-1}$。", source: { name: "text-notes.pdf", page: 2 } },
              { type: "truefalse", prompt: "常數函數的導數是 0。", answer: true, explanation: "常數不會變化。" },
              { type: "multi", prompt: "哪些是對的？", choices: ["$(\\sin x)' = \\cos x$", "$(e^x)' = e^x$", "$(\\ln x)' = x$"], answer: [0, 1], explanation: "$(\\ln x)' = 1/x$。" },
            ],
          },
        },
      ];
    if (text.includes("單字卡"))
      return [
        {
          type: "tool_use",
          name: "mcp__nook__add_flashcards",
          input: {
            cards: [
              { front: "derivative", back: "導數" },
              { front: "limit", back: "極限" },
              { front: "chain rule", back: "連鎖律" },
            ],
          },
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
  const email = await signUp(page, "整理同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await page.reload();
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  await page.evaluate(() =>
    (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() }),
  );
}

async function say(page: Page, text: string) {
  const sheet = page.locator("#nook-companion");
  if (!(await sheet.isVisible())) await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await expect(box).toBeEnabled({ timeout: 30_000 });
  // the last turn is really over (its follow-up suggestion can take a few seconds)
  await expect(sheet.getByRole("button", { name: "停止" })).toHaveCount(0, { timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __nook: { companion: { chat: { getState: () => { busy: boolean } } } } }).__nook.companion.chat.getState().busy), { timeout: 30_000 })
    .toBe(false);
  await box.fill(text);
  await box.press("Enter");
  return sheet;
}

for (const tag of ["", " @phone"])
  test(`notes, packs, a graded quiz and 錯題本${tag}`, async ({ page }) => {
    test.setTimeout(240_000);
    const p = tag ? "phone-" : "";
    await ready(page);

    // a note and a pack, as cards in the thread
    let sheet = await say(page, "幫我做筆記");
    await expect(sheet.getByRole("button", { name: "打開「導數重點」" })).toBeVisible({ timeout: 60_000 });
    sheet = await say(page, "做一份期中複習包");
    const packCard = sheet.getByRole("button", { name: "打開「微積分期中複習包」" });
    await expect(packCard).toBeVisible({ timeout: 60_000 });

    // the viewer: rendered Markdown with a table and math
    await packCard.click();
    const viewer = page.getByRole("dialog", { name: "微積分期中複習包" });
    await expect(viewer.locator("table")).toBeVisible();
    await expect(viewer.locator(".katex").first()).toBeVisible();
    if (SHOT) await viewer.screenshot({ path: `${SHOT}/${p}pack-viewer.png` });
    const md = await page.evaluate(async () => {
      const items = (await (await fetch("/api/study/items?kind=pack")).json()).items as { id: string }[];
      return (await fetch(`/api/study/items/${items[0].id}/export`)).text();
    });
    expect(md).toMatch(/^# 微積分期中複習包/);
    expect(md).toContain("| $x^n$ | $nx^{n-1}$ |");
    expect(md).toContain("資料來源：text-notes.pdf 第 1 頁");
    await page.keyboard.press("Escape");

    // a quiz in the thread: no answers sent before handing in
    sheet = await say(page, "出題考我");
    const quiz = sheet.locator('[data-yunui="quiz-card"]').last();
    await expect(quiz).toBeVisible({ timeout: 60_000 });
    const before = await page.evaluate(async () => {
      const items = (await (await fetch("/api/study/items?kind=quiz")).json()).items as { id: string }[];
      return (await fetch(`/api/study/items/${items[0].id}`)).json();
    });
    expect(before.item.questions.every((q: { answer?: unknown }) => q.answer === undefined)).toBe(true);
    await expect(quiz.getByText("還有 3 題沒答")).toBeVisible();
    await quiz.getByRole("radio").nth(0).click(); // x — wrong
    await quiz.getByRole("radio", { name: "對" }).click();
    await quiz.getByRole("checkbox").nth(0).click();
    await quiz.getByRole("checkbox").nth(1).click();
    if (SHOT) {
      await quiz.getByRole("radio").nth(0).scrollIntoViewIfNeeded();
      await sheet.screenshot({ path: `${SHOT}/${p}quiz-answering.png` });
    }
    await quiz.getByRole("button", { name: "交卷" }).click();
    await expect(quiz.getByText("答對 2 / 3")).toBeVisible({ timeout: 30_000 });
    await expect(quiz.getByText("冪次法則", { exact: false })).toBeVisible();
    if (SHOT) {
      await quiz.getByText("答對 2 / 3").scrollIntoViewIfNeeded();
      await sheet.screenshot({ path: `${SHOT}/${p}quiz-graded.png` });
      await quiz.getByText("冪次法則", { exact: false }).scrollIntoViewIfNeeded();
      await sheet.screenshot({ path: `${SHOT}/${p}quiz-graded-2.png` });
    }

    // 錯題本 has the one it got wrong
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "資料夾（L）" }).click();
    const panel = page.locator("#nook-panel");
    await panel
      .getByRole("radio", { name: "錯題" })
      .or(panel.getByRole("tab", { name: "錯題" }))
      .or(panel.getByRole("button", { name: "錯題" }))
      .first()
      .click();
    const mistake = panel.locator("li").filter({ hasText: "的導數是" }).first();
    await expect(mistake).toContainText("你答", { timeout: 20_000 });
    await expect(mistake).toContainText("答案：B.");
    // formulas typeset inline, not raw "x^2"
    await expect(mistake.locator(".katex").first()).toBeVisible();
    const raw = await mistake.evaluate((el) => {
      const c = el.cloneNode(true) as HTMLElement;
      c.querySelectorAll(".katex").forEach((k) => k.remove());
      return c.textContent ?? "";
    });
    expect(raw).not.toContain("x^2");
    if (SHOT) await panel.screenshot({ path: `${SHOT}/${p}mistakes.png` });
    await panel
      .getByRole("radio", { name: "筆記" })
      .or(panel.getByRole("tab", { name: "筆記" }))
      .or(panel.getByRole("button", { name: "筆記" }))
      .first()
      .click();
    await expect(panel.getByText("微積分期中複習包")).toBeVisible();
    await expect(panel.getByText("導數重點")).toBeVisible();
    if (SHOT) await panel.screenshot({ path: `${SHOT}/${p}notes-tab.png` });
    await panel
      .getByRole("radio", { name: "測驗" })
      .or(panel.getByRole("tab", { name: "測驗" }))
      .or(panel.getByRole("button", { name: "測驗" }))
      .first()
      .click();
    await expect(panel.getByText("最高 67 分")).toBeVisible();

    // the print page renders the pack for paper
    const ids = await page.evaluate(async () => ((await (await fetch("/api/study/items?kind=pack")).json()).items as { id: string }[]).map((i) => i.id));
    const print = await page.context().newPage();
    await print.addInitScript(() => (window.print = () => {}));
    await print.goto(`/study/print/${ids[0]}`);
    await expect(print.getByRole("heading", { name: "微積分期中複習包", level: 1 })).toBeVisible();
    await expect(print.locator("table")).toBeVisible();
    if (SHOT && !tag) await print.screenshot({ path: `${SHOT}/print.png`, fullPage: true });
    await print.close();
  });

test("flashcards go into the 單字卡 widget, and undo takes them back", async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  const sheet = await say(page, "把這些做成單字卡");
  const row = sheet.getByRole("button", { name: /做了 1 件事/ });
  await expect(row).toBeVisible({ timeout: 60_000 });
  const cards = () =>
    page.evaluate(() => {
      const w = JSON.parse(localStorage.getItem("nook-widgets") ?? "{}").state ?? {};
      const key = Object.keys(w.data ?? {}).find((k) => k.split("~")[0] === "cards");
      return key ? ((w.data[key] as { front: string }[] | null) ?? []).map((c) => c.front) : [];
    });
  await expect.poll(cards).toEqual(["derivative", "limit", "chain rule"]);
  await row.click();
  await expect(sheet.getByText("加了 3 張單字卡", { exact: false })).toBeVisible();
  await sheet.getByRole("button", { name: "復原" }).click();
  await expect.poll(cards).toEqual([]);
});
