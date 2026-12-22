import { expect, test, type Page } from "./fixtures";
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
let away = 0;

const text = (m: { content: unknown }) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content));
const isWorker = (messages: { role: string; content: unknown }[]) => messages.some((m) => text(m).includes("要整理的檔案"));

test.beforeAll(async () => {
  model = await startScriptedModel(
    PORT,
    ({ messages }) => {
      if (isWorker(messages)) {
        // the worker: read each file once, then save the pack
        const ids = [...text(messages[0]).matchAll(/id: ([0-9a-f-]{36})/g)].map((m) => m[1]);
        // a hasty worker: one page, then straight to saving; it is told what is left, reads that, and saves
        if (text(messages[0]).includes("E2E 只讀開頭")) {
          const all = messages.map(text).join("\n");
          if (all.includes("存好了，E2E")) return [{ type: "text", text: "好了。" }];
          const calls = messages.filter((m) => m.role === "assistant" && text(m).includes("tool_use")).length;
          const save = { type: "tool_use" as const, name: "mcp__nook__save_note", input: { title: "整份講義", markdown: all.includes("還沒讀完，先不要存") ? "讀完全部才存的" : "只讀了開頭就存的" } };
          if (calls === 0) return [{ type: "tool_use", name: "mcp__nook__read_material", input: { id: ids[0], from: 1, to: 1 } }];
          if (calls === 1) return [save];
          if (calls === 2) return ids.map((id) => ({ type: "tool_use" as const, name: "mcp__nook__read_material", input: { id, from: 1, to: 5 } }));
          if (calls === 3) return [save];
          return [{ type: "text", text: "好了。" }];
        }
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
      const said = messages.map(text).join("\n");
      // says it started and starts nothing, until it is sent back; the second one never does
      if (said.includes("E2E 空口說") && !result) {
        if (said.includes("E2E 空口說兩次") || !said.includes("那段回覆已經收回")) return [{ type: "text", text: "沒問題，我已經啟動任務。我會把它放在背景處理，好了之後會通知你。" }];
        return [{ type: "tool_use", name: "mcp__nook__start_study_job", input: { kind: "note", title: "整份講義", brief: "E2E 只讀開頭：整份做成講義。" } }];
      }
      if (result) return [{ type: "text", text: "已經在背景開始整理，你可以先做別的，好了會跟你說。" }];
      if (lastUserText(messages).includes("E2E 斷線中途"))
        return [{ type: "tool_use", name: "mcp__nook__start_study_job", input: { kind: "pack", title: "中途斷線複習包", brief: "E2E 斷線中途：整理成複習包。" } }];
      if (lastUserText(messages).includes("E2E 斷線"))
        return [{ type: "tool_use", name: "mcp__nook__start_study_job", input: { kind: "pack", title: "斷線複習包", brief: "E2E 斷線：整理成複習包。" } }];
      if (lastUserText(messages).includes("複習包"))
        return [{ type: "tool_use", name: "mcp__nook__start_study_job", input: { kind: "pack", title: "期中複習包", brief: "把講義整理成期中複習包，分節列重點。" } }];
      return [{ type: "text", text: "你好。" }];
    },
    // the worker takes a moment per step, so the work can be seen in progress
    {
      delayMs: ({ messages }) => (isWorker(messages) ? 2500 : 0),
      // the model goes away for the worker's first five requests
      failWith: ({ messages }) => {
        const all = messages.map(text).join("");
        if (!isWorker(messages) || !all.includes("E2E 斷線")) return undefined;
        // the second one dies for good (not worth a retry to the SDK) once the files were read: only going on from there helps
        if (all.includes("E2E 斷線中途")) return all.includes("tool_result") && !all.includes("剛才連線斷了") ? 504 : undefined;
        return away++ < 5 ? 502 : undefined;
      },
    },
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

test("a reply that says it started and didn't is taken back, the work really starts, and every page is read before saving", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 空口說：讀完所有做成講義");
  await box.press("Enter");
  const card = sheet.locator("[data-job]").first();
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(sheet.getByText("已經在背景開始整理，你可以先做別的，好了會跟你說。")).toBeVisible({ timeout: 30_000 });
  await expect(sheet.getByText("沒問題，我已經啟動任務。")).toHaveCount(0);
  await expect(card).toHaveAttribute("data-status", "done", { timeout: 90_000 });
  const body = await page.evaluate(async () => {
    const { items } = (await (await fetch("/api/study/items?kind=note")).json()) as { items: { id: string; title: string }[] };
    return JSON.stringify(await (await fetch(`/api/study/items/${items.find((i) => i.title === "整份講義")!.id}`)).json());
  });
  expect(body).toContain("讀完全部才存的");
  // the taken-back words are not in the kept thread either
  await page.reload();
  await openRoom(page);
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  await expect(sheet.getByText("已經在背景開始整理，你可以先做別的，好了會跟你說。")).toBeVisible({ timeout: 20_000 });
  await expect(sheet.getByText("沒問題，我已經啟動任務。")).toHaveCount(0);
});

test("still nothing started after being sent back: the student is told so", async ({ page }) => {
  test.setTimeout(120_000);
  await ready(page);
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 空口說兩次：讀完所有做成講義");
  await box.press("Enter");
  await expect(sheet.getByText(/這一次其實沒有開始做，也不會有通知/)).toBeVisible({ timeout: 60_000 });
  await expect(sheet.locator("[data-job]")).toHaveCount(0);
});

test("a model that is away for a while doesn't lose the background work", async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page);
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 斷線也要做完");
  await box.press("Enter");
  await expect(sheet.locator("[data-job]").first()).toHaveAttribute("data-status", "done", { timeout: 180_000 });
  expect(away).toBeGreaterThan(5);
});

test("background work the gateway cuts off for good goes on from what it had read", async ({ page }) => {
  test.setTimeout(300_000);
  await ready(page);
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 斷線中途也要做完");
  await box.press("Enter");
  await expect(sheet.locator("[data-job]").first()).toHaveAttribute("data-status", "done", { timeout: 240_000 });
});
