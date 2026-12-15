import { expect, test, type Page } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { openRoom, signUp, settled } from "./helpers";
import { lastToolResult, lastUserText, startScriptedModel } from "./scripted-model";

/*
 * The companion end to end: the real Agent SDK session, Nook's MCP tools over the bridge,
 * the page running them against IndexedDB, threads in Postgres. Only the model is scripted
 * (tests/e2e/scripted-model.ts), so these run without a key and never flake on wording.
 * Needs the dev server started with NOOK_AGENT_TEST_BASE_URL=http://127.0.0.1:3199 and a database.
 */

const PORT = 3199;
const WEB = 3198;
let model: Server;
let web: Server;

test.beforeAll(async () => {
  web = createServer((_req, res) =>
    res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(`<!doctype html><html><head><title>並行頁面</title></head><body><article><p>${"連鎖律是外層導數乘內層導數。".repeat(12)}</p></article></body></html>`),
  );
  await new Promise<void>((r) => web.listen(WEB, "127.0.0.1", () => r()));
  model = await startScriptedModel(PORT, ({ messages }) => {
    const result = lastToolResult(messages);
    if (lastUserText(messages).includes("並行讀兩頁"))
      return result
        ? [{ type: "text", text: "兩頁都讀完了。" }]
        : [
            { type: "tool_use", name: "WebFetch", input: { url: `http://127.0.0.1:${WEB}/a`, prompt: "摘要" } },
            { type: "tool_use", name: "WebFetch", input: { url: `http://127.0.0.1:${WEB}/b`, prompt: "摘要" } },
          ];
    if (result) return [{ type: "text", text: result.includes("added") ? "加好了兩項，都排在今天。" : "做好了。" }];
    const text = lastUserText(messages);
    if (text.includes("加兩個任務"))
      return [
        { type: "text", text: "好，我來加。" },
        {
          type: "tool_use",
          name: "mcp__nook__add_tasks",
          input: {
            tasks: [
              { title: "E2E 甲", estimate: 1 },
              { title: "E2E 乙", estimate: 2 },
            ],
          },
        },
      ];
    return [{ type: "text", text: "你好，我在。" }];
  });
});
test.afterAll(async () => {
  await new Promise((r) => model?.close(r));
  await new Promise((r) => web?.close(r));
});

async function ready(page: Page) {
  await openRoom(page);
  const email = await signUp(page, "夥伴同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await page.reload();
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  await page.evaluate(() =>
    (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() }),
  );
  return email!;
}

async function openSheet(page: Page) {
  await page.keyboard.press("a");
  const sheet = page.locator("#nook-companion");
  await expect(sheet.getByRole("textbox", { name: "跟夥伴說" })).toBeVisible({ timeout: 20_000 });
  return sheet;
}

const tasks = (page: Page) =>
  page.evaluate(async () => {
    const req = indexedDB.open("nook");
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    return new Promise<{ title: string; deletedAt: number | null }[]>((r) => {
      const q = db.transaction("tasks").objectStore("tasks").getAll();
      q.onsuccess = () => r(q.result as { title: string; deletedAt: number | null }[]);
    });
  });

test("a tool round trip runs on the page with real results, and undo takes it back", { tag: "@smoke" }, async ({ page }) => {
  test.setTimeout(150_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("幫我加兩個任務");
  await box.press("Enter");
  await expect(sheet.getByText("加好了兩項，都排在今天。")).toBeVisible({ timeout: 90_000 });

  // the page really created them
  await expect.poll(async () => (await tasks(page)).filter((t) => t.title.startsWith("E2E") && !t.deletedAt).length).toBe(2);
  // one row: what it did, opening to the step with 復原
  const row = sheet.getByRole("button", { name: /做了 1 件事/ });
  await expect(row).toBeVisible();
  await row.click();
  await expect(sheet.getByText("加了 2 項任務")).toBeVisible();
  await sheet.getByRole("button", { name: "復原" }).click();
  await expect.poll(async () => (await tasks(page)).filter((t) => t.title.startsWith("E2E") && !t.deletedAt).length).toBe(0);
  await expect(sheet.getByText("已復原").first()).toBeVisible();

  // the thread on the server knows it was taken back
  const threadId = await page.evaluate(() => (window as unknown as { __nook: { companion: { chat: { getState: () => { threadId: string } } } } }).__nook.companion.chat.getState().threadId);
  await expect
    .poll(async () => {
      const j = await page.evaluate(async (id) => (await fetch(`/api/agent/threads/${id}`)).json(), threadId);
      return (j.messages as { data: { steps?: { undone?: boolean }[] } }[]).some((m) => m.data.steps?.some((s) => s.undone));
    })
    .toBe(true);
});

test("after a focus session the companion speaks up by its dock icon", async ({ page }) => {
  test.setTimeout(90_000);
  await ready(page);
  await page.route("**/api/agent/nudge", (r) => r.fulfill({ json: { say: "25 分鐘完成了，喝口水再繼續？", action: { label: "休息 5 分", command: "break:5" }, id: crypto.randomUUID() } }));
  // a focus session ends (the observer waits a moment for the student's note)
  await page.evaluate(() => {
    const t = (window as unknown as { __nook: { timer: { getState: () => { start: () => void; _complete: () => void } } } }).__nook.timer.getState();
    t.start();
    t._complete();
  });
  const bubble = page.locator("[data-nudge]");
  await expect(bubble).toBeVisible({ timeout: 40_000 });
  await expect(bubble.getByText("25 分鐘完成了，喝口水再繼續？")).toBeVisible();
  await expect(bubble.getByText(/剛專注完/)).toBeVisible();
  await bubble.getByRole("button", { name: "休息 5 分" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __nook: { timer: { getState: () => { phase: string; status: string } } } }).__nook.timer.getState()))
    .toMatchObject({ phase: "short", status: "running" });
  // it stays in the thread as a nudge
  const sheet = await openSheet(page);
  await expect(sheet.locator("[data-role=nudge]").getByText("25 分鐘完成了，喝口水再繼續？")).toBeVisible();
});

test("one thread follows you to another device", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("嗨");
  await box.press("Enter");
  await expect(sheet.getByText("你好，我在。")).toBeVisible({ timeout: 90_000 });
  // a local command: no model turn, but the thread records it
  await box.fill("暫停");
  await box.press("Enter");
  await expect(sheet.locator("[data-role=local]").getByText("暫停計時")).toBeVisible();

  // the second device: same account, fresh browser
  const other = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 1280, height: 800 } });
  const p2 = await other.newPage();
  await openRoom(p2);
  await p2.keyboard.press("a");
  const sheet2 = p2.locator("#nook-companion");
  await expect(sheet2.getByRole("textbox", { name: "跟夥伴說" })).toBeVisible({ timeout: 20_000 });
  await sheet2.getByRole("button", { name: /對話：.*（切換）/ }).click();
  const items = p2.getByRole("menuitem").filter({ hasNotText: "新對話" });
  await expect(items.first()).toBeVisible();
  await items.first().click();
  await expect(sheet2.getByText("你好，我在。")).toBeVisible({ timeout: 15_000 });
  await expect(sheet2.getByText("嗨", { exact: true })).toBeVisible();
  await expect(sheet2.locator("[data-role=local]").getByText("暫停計時")).toBeVisible();
  await other.close();
});

test("the panel keeps the height you drag it to", async ({ page }) => {
  test.setTimeout(90_000);
  await ready(page);
  await page.evaluate(() => (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ panelH: null }));
  const sheet = await openSheet(page);
  await settled(page);
  const h0 = (await sheet.boundingBox())!.height;
  const edge = (await sheet.getByRole("separator", { name: "拖曳調整高度" }).boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 100, { steps: 6 });
  await page.mouse.up();
  const h1 = (await sheet.boundingBox())!.height;
  expect(h1).toBeLessThan(h0 - 60);
  await page.reload();
  await openRoom(page);
  await openSheet(page);
  await settled(page);
  expect(Math.abs((await page.locator("#nook-companion").boundingBox())!.height - h1)).toBeLessThan(4);
});

test("a model that isn't offered any more is said, not quietly swapped", async ({ page }) => {
  test.setTimeout(90_000);
  await ready(page);
  await page.evaluate(() => (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "retired-model-1" }));
  const sheet = await openSheet(page);
  const note = sheet.getByRole("status").filter({ hasText: "retired-model-1" });
  await expect(note).toContainText("現在沒有提供");
  await note.getByRole("button", { name: "改用預設" }).click();
  await expect(note).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __nook: { companion: { chat: { getState: () => { model: string } } } } }).__nook.companion.chat.getState().model)).toBe("");
});

test("a nudge stored before the thread's first message does not eat the reply", async ({ page }) => {
  test.setTimeout(150_000);
  await ready(page);
  const sheet = await openSheet(page);
  // the companion spoke up (the nudge is on the thread), then the student writes for the first time: the nudge rides
  // along with that message, it is not a message of its own whose result could end the reply early
  const nudge = await page.evaluate(async () => {
    const { threadId } = (window as unknown as { __nook: { companion: { chat: { getState: () => { threadId: string } } } } }).__nook.companion.chat.getState();
    // a zone where it is midday right now, so the night rule doesn't decide this test by the clock
    const d = new Date();
    let tz = (12 * 60 - (d.getUTCHours() * 60 + d.getUTCMinutes()) + 1440) % 1440;
    if (tz > 840) tz -= 1440;
    const now = { now: "x", tz, page: "home", scene: "x", timer: { phase: "focus", status: "idle", remainingMin: 25 }, lang: "zh-TW" };
    const body = { moment: { kind: "first_open", label: "今天第一次打開" }, level: "often", typing: false, focusRunning: false, now, threadId };
    return (
      await fetch("/api/agent/nudge", { method: "POST", headers: { "content-type": "application/json", "x-nook-test-say": encodeURIComponent("今天想從哪裡開始？") }, body: JSON.stringify(body) })
    ).json();
  });
  expect(nudge.say, JSON.stringify(nudge)).toBeTruthy();
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("嗨");
  await box.press("Enter");
  await expect(sheet.getByText("你好，我在。")).toBeVisible({ timeout: 60_000 });
  await expect(sheet.getByText("夥伴這次沒有說話。")).toHaveCount(0);
});

for (const tag of ["", " @phone"])
  test(`parallel calls of one tool ask once: one block lists them, one answer covers both${tag}`, async ({ page }) => {
    test.setTimeout(150_000);
    await ready(page);
    const sheet = await openSheet(page);
    const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
    await box.fill("並行讀兩頁");
    await box.press("Enter");
    await expect(sheet.getByText("可以讀這幾個網頁嗎？")).toHaveCount(1, { timeout: 60_000 });
    await expect(sheet.getByText(`http://127.0.0.1:${WEB}/a`)).toBeVisible();
    await expect(sheet.getByText(`http://127.0.0.1:${WEB}/b`)).toBeVisible();
    await expect(sheet.getByRole("button", { name: "這次可以" })).toHaveCount(1);
    // the tool's own name isn't shown
    await expect(sheet.getByText("WebFetch")).toHaveCount(0);
    if (process.env.NOOK_SHOTS) await sheet.screenshot({ path: `${process.env.NOOK_SHOTS}/merged-approval-${test.info().project.name}.png` });
    await sheet.getByRole("button", { name: "這次可以" }).first().click();
    // both calls ran (the one answer covered both): two steps in the row
    await expect(sheet.getByText("兩頁都讀完了。")).toBeVisible({ timeout: 90_000 });
    await expect(sheet.getByRole("button", { name: /做了 2 件事/ })).toBeVisible();
  });
