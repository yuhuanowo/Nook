import { expect, test, type Page } from "@playwright/test";
import type { Server } from "node:http";
import { openRoom, signUp } from "./helpers";
import { lastToolResult, lastUserText, startScriptedModel } from "./scripted-model";

/*
 * Background study work (B3), with the scripted model playing both the companion and the worker:
 * "把講義整理成期中複習包" starts a job; the thread follows its steps; the student goes and does
 * something else; when it's done the companion's bubble says so, the result is in the thread and
 * in 資料夾 → 筆記.
 * Needs the dev server with NOOK_AGENT_TEST_BASE_URL=http://127.0.0.1:3199 and a database.
 */

const PORT = 3199;
const SHOT = process.env.NOOK_SHOTS;
let model: Server;

const text = (m: { content: unknown }) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content));
const isWorker = (messages: { role: string; content: unknown }[]) => messages.some((m) => text(m).includes("要整理的檔案"));

test.beforeAll(async () => {
  model = await startScriptedModel(
    PORT,
    ({ messages }) => {
      if (isWorker(messages)) {
        // the worker: read each file once, then save the pack
        const ids = [...text(messages[0]).matchAll(/id: ([0-9a-f-]{36})/g)].map((m) => m[1]);
        const reads = messages.filter((m) => m.role === "user" && text(m).includes("tool_result")).length;
        if (reads < ids.length) return [{ type: "tool_use", name: "mcp__nook__read_material", input: { id: ids[reads], from: 1, to: 5 } }];
        if (reads === ids.length)
          return [
            {
              type: "tool_use",
              name: "mcp__nook__save_pack",
              input: { title: "期中複習包", markdown: "## 一、細胞\n\n- 細胞膜控制物質進出\n\n## 二、導數\n\n- 連鎖律：$(f(g(x)))' = f'(g(x))g'(x)$", sources: [{ name: "slides.pptx", page: 1 }] },
            },
          ];
        return [{ type: "text", text: "存好了。" }];
      }
      const result = lastToolResult(messages);
      if (result) return [{ type: "text", text: "已經在背景開始整理，你可以先做別的，好了會跟你說。" }];
      if (lastUserText(messages).includes("複習包"))
        return [{ type: "tool_use", name: "mcp__nook__start_study_job", input: { kind: "pack", title: "期中複習包", brief: "把講義整理成期中複習包，分節列重點。" } }];
      return [{ type: "text", text: "你好。" }];
    },
    // the worker takes a moment per step, so the work can be seen in progress
    { delayMs: ({ messages }) => (isWorker(messages) ? 2500 : 0) },
  );
});
test.afterAll(async () => {
  await new Promise((r) => model?.close(r));
});

async function ready(page: Page) {
  await openRoom(page);
  const email = await signUp(page, "背景同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await page.reload();
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  await page.evaluate(() =>
    (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() }),
  );
  // two files in the folder
  await page.getByRole("button", { name: "資料夾（L）" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page
    .locator("#nook-panel")
    .getByText(/拖進講義/)
    .click();
  await (await chooser).setFiles(["tests/fixtures/study/text-notes.pdf", "tests/fixtures/study/slides.pptx"]);
  await expect(page.locator("#nook-panel li").filter({ hasText: "text-notes.pdf" }).first()).toContainText("PDF · 2 頁", { timeout: 60_000 });
  await expect(page.locator("#nook-panel li").filter({ hasText: "slides.pptx" }).first()).toContainText("投影片 · 2 張", { timeout: 60_000 });
  await page.keyboard.press("Escape");
}

for (const tag of ["", " @phone"])
  test(`a long job runs in the background and says when it's done${tag}`, async ({ page }) => {
    test.setTimeout(180_000);
    const p = tag ? "phone-" : "";
    await ready(page);
    await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
    const sheet = page.locator("#nook-companion");
    const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
    await box.fill("把資料夾的講義整理成期中複習包");
    await box.press("Enter");

    // the job card follows the work
    const card = sheet.locator("[data-job]").first();
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card).toContainText("在背景整理");
    await expect(card).toContainText("讀「text-notes.pdf」");
    if (SHOT) {
      await card.scrollIntoViewIfNeeded();
      await sheet.screenshot({ path: `${SHOT}/${p}job-running.png` });
    }

    // the student does something else meanwhile
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "任務（T）" }).click();
    await expect(page.locator("#nook-panel")).toBeVisible();
    await page.keyboard.press("Escape");

    // done: the bubble by the companion's icon says so
    const bubble = page.locator("[data-nudge]");
    await expect(bubble).toContainText("「期中複習包」整理好了", { timeout: 90_000 });
    if (SHOT) await page.screenshot({ path: `${SHOT}/${p}job-done-bubble.png` });

    // the thread has the result; the card shows it too
    await bubble.getByRole("button", { name: "回覆" }).click();
    // and the companion's own reply to the request is still there (not an empty "沒有說話")
    await expect(sheet.getByText("已經在背景開始整理，你可以先做別的，好了會跟你說。")).toBeVisible();
    await expect(sheet.getByText("夥伴這次沒有說話。")).toHaveCount(0);
    await expect(sheet.getByText("背景工作完成：把 2 份資料整理成複習包「期中複習包」。")).toBeVisible({ timeout: 20_000 });
    await expect(card).toHaveAttribute("data-status", "done");
    await expect(sheet.getByRole("button", { name: "打開「期中複習包」" }).first()).toBeVisible();
    if (SHOT) await sheet.screenshot({ path: `${SHOT}/${p}job-done-thread.png` });

    // and it's in the folder, with the steps it took
    const items = await page.evaluate(async () => (await (await fetch("/api/study/items?kind=pack")).json()).items as { title: string }[]);
    expect(items.map((i) => i.title)).toContain("期中複習包");
    const jobs = await page.evaluate(async () => (await (await fetch("/api/study/jobs")).json()).jobs as { kind: string; status: string; steps: { label: string; state: string }[]; seen: boolean }[]);
    const job = jobs.find((j) => j.kind === "study-pack")!;
    expect(job.status).toBe("done");
    expect(job.steps.map((s) => s.state)).toEqual(["done", "done", "done", "done"]);
    expect(job.seen).toBe(true);
  });
