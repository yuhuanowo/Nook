import { expect, test, type Page } from "@playwright/test";
import { openRoom } from "./helpers";

/*
 * The companion's chat interface against a scripted stream (no model, no key):
 * thinking, tool steps that really change the page, a rendered Markdown answer,
 * stats, a question with choices, model choice, what is shared, and failures.
 */

const MODELS = [
  { id: "model-a", label: "Model A", thinking: true, images: true },
  { id: "model-b", label: "Model B", thinking: false, images: false },
];

type Ev = Record<string, unknown>;
const sse = (events: Ev[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");

async function mock(page: Page, reply: (body: Record<string, unknown>, turn: number) => Ev[]) {
  const sent: Record<string, unknown>[] = [];
  await page.route("**/api/agent/status", (r) => r.fulfill({ json: { enabled: true, needsLogin: false, limit: 40, used: 3, models: MODELS, model: "model-a" } }));
  await page.route("**/api/agent", async (r) => {
    const body = r.request().postDataJSON() as Record<string, unknown>;
    sent.push(body);
    await r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse(reply(body, sent.length)) });
  });
  return sent;
}

async function openCompanion(page: Page) {
  await openRoom(page);
  await page.evaluate(() => localStorage.removeItem("nook.companion"));
  await page.keyboard.press("a");
  const panel = page.locator(".nook-panel");
  await expect(panel.getByRole("textbox", { name: "跟夥伴說" })).toBeVisible();
  return panel;
}

test("thinking, tool steps, Markdown answer and stats", async ({ page }) => {
  const sent = await mock(page, () => [
    { type: "start", model: "model-a" },
    { type: "thinking", delta: "先看今天的任務，" },
    { type: "thinking", delta: "再拆成兩段。" },
    { type: "tool", id: "t1", name: "add_tasks", status: "running" },
    {
      type: "tool",
      id: "t1",
      name: "add_tasks",
      status: "running",
      input: {
        tasks: [
          { title: "微積分 5-2 前半", estimate: 1 },
          { title: "微積分 5-2 後半", estimate: 2 },
        ],
      },
    },
    {
      type: "action",
      toolId: "t1",
      action: {
        type: "add_tasks",
        tasks: [
          { title: "微積分 5-2 前半", estimate: 1 },
          { title: "微積分 5-2 後半", estimate: 2 },
        ],
      },
    },
    { type: "tool", id: "t1", name: "", status: "done" },
    { type: "text", delta: "加好了：\n\n| 時段 | 內容 |\n| --- | --- |\n| 19:00 | **前半** |\n| 19:30 | 後半 |\n\n算式 $x^2$。" },
    { type: "stats", inputTokens: 900, outputTokens: 120, latencyMs: 4200, firstTokenMs: 800 },
    { type: "done" },
  ]);
  const panel = await openCompanion(page);
  // the composer shows what is shared; take exams away
  await expect(panel.getByRole("button", { name: "不分享考試" })).toBeVisible();
  await panel.getByRole("button", { name: "不分享考試" }).click();
  const box = panel.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("幫我拆微積分");
  await box.press("Enter");

  await expect(panel.getByRole("button", { name: /想了 \d+ 秒/ })).toBeVisible();
  await panel.getByRole("button", { name: /想了 \d+ 秒/ }).click();
  await expect(panel.getByText("先看今天的任務，再拆成兩段。")).toBeVisible();
  await expect(panel.getByText("新增任務")).toBeVisible();
  await expect(panel.getByText("微積分 5-2 後半 · 2 個番茄")).toBeVisible();
  await expect(panel.getByRole("table")).toBeVisible();
  await expect(panel.locator("strong", { hasText: "前半" })).toBeVisible();
  await expect(panel.locator(".katex").first()).toBeVisible();
  await expect(panel.getByText("120 tokens")).toBeVisible();
  await expect(panel.getByText("4.2 秒")).toBeVisible();
  await expect(panel.getByRole("button", { name: "複製" })).toBeEnabled();
  await expect(panel.getByText("Model A").first()).toBeVisible();

  // the tool step really ran on this page
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const req = indexedDB.open("nook");
        const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
        return new Promise<string[]>((r) => {
          const q = db.transaction("tasks").objectStore("tasks").getAll();
          q.onsuccess = () => r((q.result as { title: string }[]).map((t) => t.title));
        });
      }),
    )
    .toEqual(expect.arrayContaining(["微積分 5-2 前半", "微積分 5-2 後半"]));

  // what went to the server: no model (the server picks its default), and no exams
  expect(sent[0].model).toBeUndefined();
  expect((sent[0].context as Record<string, unknown>).exams).toBeUndefined();
  expect((sent[0].context as Record<string, unknown>).tasks).toBeDefined();
});

test("a question with choices is answered in the chat", async ({ page }) => {
  const sent = await mock(page, (_b, turn) =>
    turn === 1
      ? [
          { type: "start", model: "model-a" },
          { type: "tool", id: "q1", name: "ask_choice", status: "running" },
          { type: "ask", toolId: "q1", ask: { question: "今晚先讀哪一科？", options: ["微積分", "英文", "物理"] } },
          { type: "tool", id: "q1", name: "", status: "done" },
          { type: "done" },
        ]
      : [{ type: "start", model: "model-a" }, { type: "text", delta: "好，先讀英文。" }, { type: "done" }],
  );
  const panel = await openCompanion(page);
  const box = panel.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("我不知道先讀哪科");
  await box.press("Enter");
  await expect(panel.getByText("今晚先讀哪一科？").first()).toBeVisible();
  await panel.getByRole("radio", { name: "英文" }).click();
  await panel.getByRole("button", { name: "回答", exact: true }).click();
  await expect(panel.getByText("好，先讀英文。")).toBeVisible();
  await expect(panel.getByText("你回答了：英文")).toBeVisible();
  const last = (sent[1].messages as { role: string; text: string }[]).at(-1);
  expect(last).toEqual({ role: "user", text: "英文" });
});

test("a failed model says why, and another model can retry", async ({ page }) => {
  const sent = await mock(page, (body) =>
    body.model === "model-b"
      ? [{ type: "start", model: "model-b" }, { type: "text", delta: "換這個就好了。" }, { type: "done" }]
      : [{ type: "start", model: "model-a" }, { type: "retry", attempt: 1, max: 10 }, { type: "error", code: "unavailable", message: "這個模型現在連不上，換一個或等一下再試。" }, { type: "done" }],
  );
  const panel = await openCompanion(page);
  const box = panel.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("嗨");
  await box.press("Enter");
  await expect(panel.getByText("這個模型現在連不上")).toBeVisible();
  await panel.getByRole("button", { name: "選模型" }).click();
  await page.getByRole("option", { name: /Model B/ }).click();
  // model B can't see pictures or show its thinking
  await expect(panel.getByRole("button", { name: "這個模型看不到圖片" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: /^深入想/ })).toHaveCount(0);
  await panel.getByRole("button", { name: "再試一次" }).click();
  await expect(panel.getByText("換這個就好了。")).toBeVisible();
  expect(sent.at(-1)?.model).toBe("model-b");
  // the failed answer is gone, the question is asked once
  expect((sent.at(-1)?.messages as unknown[]).length).toBe(1);
  // the conversation survives a reload
  await page.reload();
  await openRoom(page);
  await page.keyboard.press("a");
  await expect(page.locator(".nook-panel").getByText("換這個就好了。")).toBeVisible();
});
