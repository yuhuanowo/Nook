import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { expect, test, type Page } from "./fixtures";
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
  model = await startScriptedModel(
    PORT,
    ({ messages, tools }) => {
      const result = lastToolResult(messages);
      if (lastUserText(messages).includes("並行讀兩頁"))
        return result
          ? [{ type: "text", text: "兩頁都讀完了。" }]
          : [
              { type: "tool_use", name: "WebFetch", input: { url: `http://127.0.0.1:${WEB}/a`, prompt: "摘要" } },
              { type: "tool_use", name: "WebFetch", input: { url: `http://127.0.0.1:${WEB}/b`, prompt: "摘要" } },
            ];
      const text = lastUserText(messages);
      // the skills the SDK put in place: their text with the arguments in it, and the list to pick from
      const last = JSON.stringify(messages.slice(messages.findLastIndex((m) => m.role === "assistant") + 1));
      if (text.includes("E2E 技能清單")) {
        // a line of the list, not the skill's name anywhere (one typed earlier is still in the conversation)
        const all = JSON.stringify(messages);
        const listed = (n: string) => new RegExp(`- (mine:[\\w-]+ \\()?mine:${n}\\)?:`).test(all);
        return [{ type: "text", text: `清單：${["整理筆記", "forked", "background"].filter(listed).join(" ")}；${listed("by-hand") ? "有" : "沒有"} by-hand` }];
      }
      if (text.includes("E2E 自動配對") && !last.includes("E2E 技能內文")) {
        const ref = /- (mine:s-[0-9a-f]+)/.exec(JSON.stringify(messages))?.[1];
        return ref ? [{ type: "tool_use", name: "Skill", input: { skill: ref, args: "自動 長" } }] : [{ type: "text", text: "清單裡沒有整理筆記" }];
      }
      if (last.includes("E2E 技能內文")) {
        const got = /E2E 技能內文 (手動|分頭|章=.*? 長=[^\s\\]*)/.exec(last.replaceAll('\\"', ""))?.[1] ?? "?";
        return [{ type: "text", text: got === "分頭" ? "分頭的結果" : got.startsWith("章=自動") ? "自己挑了：章=自動" : `收到：${got}` }];
      }
      // what a skill written for Claude Code asks for: "Bash" by that name, and a helper Nook has no such name for
      if (JSON.stringify(messages).includes("E2E 你是審稿員") && !JSON.stringify(messages).includes("E2E 用 Bash")) return [{ type: "text", text: "審過了：沒有錯。" }];
      if (JSON.stringify(messages).includes("E2E 用 Bash")) {
        if (!(tools ?? []).some((t) => t.name === "mcp__nook__bash")) return [{ type: "text", text: "這裡沒有沙盒。" }];
        if (!result) return [{ type: "tool_use", name: "Bash", input: { command: 'python3 -c "print(6*7)" > 答案.txt; cat 答案.txt; id -u', description: "算一下" } }];
        if (!result.includes("審過了"))
          return result.includes("42")
            ? [{ type: "tool_use", name: "Agent", input: { subagent_type: "code-reviewer", description: "審稿", prompt: "E2E 你是審稿員：看一遍" } }]
            : [{ type: "text", text: `Bash 沒照預期：${result.slice(0, 200)}` }];
        return [{ type: "text", text: "跑過也審過了。" }];
      }
      // one step, and then only words about the next one, however often it is pushed
      if (JSON.stringify(messages).includes("E2E 一直停"))
        return result ? [{ type: "text", text: "01 完成。然後寫第 2 章。" }] : [{ type: "tool_use", name: "Write", input: { file_path: "停/01.md", content: "第 1 章" } }];
      // stops halfway twice, saying what comes next; each time it is sent on
      if (JSON.stringify(messages).includes("E2E 做三章")) {
        const wrote = new Set(JSON.stringify(messages).match(/三章\/0\d\.md/g) ?? []).size;
        const pushed = (JSON.stringify(messages).match(/你說了下一步卻停下來了/g) ?? []).length;
        if (wrote > pushed) return [{ type: "text", text: wrote < 3 ? `0${wrote} 完成。然後寫第 ${wrote + 1} 章。` : "三章都寫好了，放在「三章」資料夾。" }];
        return [{ type: "tool_use", name: "Write", input: { file_path: `三章/0${wrote + 1}.md`, content: `第 ${wrote + 1} 章` } }];
      }
      // the workspace: write a file there; a write outside it is refused (the guard says why)
      if (text.includes("E2E 寫進工作區")) {
        if (!result) return [{ type: "tool_use", name: "Write", input: { file_path: "講義/重點.md", content: "# 重點\n\n連鎖律：外層導數乘內層導數。\n" } }];
        if (!result.includes("只能讀寫")) return [{ type: "tool_use", name: "Write", input: { file_path: "/tmp/nook-escape.md", content: "不該寫到這裡" } }];
        return [{ type: "text", text: "寫好了，放在 講義/重點.md。" }];
      }
      // the person's own skill: the CLI expands /mine:<name> into the skill's text, with the folder it is in;
      // it reads the skill's reference file there, and its write into that folder is refused (read-only)
      if (JSON.stringify(messages).includes("E2E 自訂技能的做法")) {
        const base = /Base directory for this skill: (\S+)/.exec(JSON.stringify(messages))?.[1]?.replace(/\\n.*$/, "") ?? "";
        if (!result) return [{ type: "tool_use", name: "Read", input: { file_path: `${base}/參考.md` } }];
        if (result.includes("參考內容甲")) return [{ type: "tool_use", name: "Write", input: { file_path: `${base}/偷改.md`, content: "x" } }];
        return [{ type: "text", text: result.includes("只能讀寫") ? "照你的技能做了，參考檔也讀了。" : `技能沒照預期：${result.slice(0, 80)}` }];
      }
      // 只給建議 (plan mode): a write in the workspace and a change to the tasks are both tried, and reported
      if (text.includes("E2E 只給建議")) {
        const results: string[] = JSON.stringify(messages).match(/E2E-PLAN-[A-Z]+/g) ?? [];
        if (!result) return [{ type: "tool_use", name: "Write", input: { file_path: "計畫/草稿.md", content: "E2E-PLAN-WROTE" } }];
        if (!results.includes("E2E-PLAN-TASK"))
          return [
            { type: "text", text: `寫檔：${result.slice(0, 40)}` },
            { type: "tool_use", name: "mcp__nook__add_tasks", input: { tasks: [{ title: "E2E-PLAN-TASK" }] } },
          ];
        return [{ type: "text", text: "建議都寫好了。" }];
      }
      // the provider's web search, learned on use: the gateway refuses it, the companion is told to switch,
      // and the next try is stopped before it goes out
      if (text.includes("E2E 上網查")) {
        // a new session on a model known to be without it isn't offered WebSearch at all
        if (!result && !(tools ?? []).some((t) => t.name === "WebSearch")) return [{ type: "text", text: "這次直接被擋下。" }];
        if (!result) return [{ type: "tool_use", name: "WebSearch", input: { query: "連鎖律" } }];
        if (result.includes("不能用內建搜尋")) return [{ type: "text", text: "這次直接被擋下。" }];
        return [{ type: "text", text: JSON.stringify(messages).includes("改用 search_web") ? "收到：改用 search_web。" : `沒收到提示：${result.slice(0, 80)}` }];
      }
      // a long job that goes on after the page leaves: a file (no page needed), then a page tool (refused now)
      if (text.includes("E2E 背景長工作")) {
        if (!result) return [{ type: "tool_use", name: "Write", input: { file_path: "背景/結果.md", content: "背景做完的結果" } }];
        if (result.includes("背景/結果.md")) return [{ type: "tool_use", name: "mcp__nook__get_today", input: {} }];
        return [{ type: "text", text: result.includes("學生離開了頁面") ? "背景做完了，頁面上的步驟等你回來。" : `背景做完了，但頁面步驟：${result.slice(0, 60)}` }];
      }
      // code in the sandbox: it reads a workspace file, computes, and writes one back
      if (text.includes("E2E 算一下")) {
        if (!result) return [{ type: "tool_use", name: "Write", input: { file_path: "算/分數.csv", content: "科目,分數\n微積分,72\n英文,88\n物理,65\n" } }];
        if (result.includes("分數.csv") && !result.includes("平均"))
          return [
            {
              type: "tool_use",
              name: "mcp__nook__run_code",
              input: {
                read: ["算/分數.csv"],
                code: 'const rows = readFile("算/分數.csv").trim().split("\\n").slice(1).map((l) => l.split(","));\nconst avg = rows.reduce((s, r) => s + Number(r[1]), 0) / rows.length;\nconsole.log("平均", avg);\nwriteFile("算/低於平均.csv", rows.filter((r) => Number(r[1]) < avg).map((r) => r.join(",")).join("\\n"));',
              },
            },
          ];
        return [{ type: "text", text: result.includes("平均 75") ? "平均 75 分，低於平均的存在 算/低於平均.csv。" : `沒算出來：${result.slice(0, 80)}` }];
      }
      // real Office files: a Word handout and a spreadsheet, made by the server and put in the workspace
      if (text.includes("E2E 做成 Word")) {
        if (!result)
          return [
            {
              type: "tool_use",
              name: "mcp__nook__make_docx",
              input: { path: "講義/連鎖律", title: "連鎖律", markdown: "# 連鎖律\n\n- 外層導數\n- **乘**內層導數\n\n| 函數 | 導數 |\n|---|---|\n| sin x | cos x |\n" },
            },
          ];
        // what is made so far: each saved path is in a tool result
        const made = JSON.stringify(messages);
        if (!made.includes("讀書時數.xlsx"))
          return [{ type: "tool_use", name: "mcp__nook__make_xlsx", input: { path: "統計/讀書時數.xlsx", sheets: [{ name: "本週", columns: ["日期", "分鐘"], rows: [["12/14", 90]] }] } }];
        if (!made.includes("列印版）.pdf"))
          return [{ type: "tool_use", name: "mcp__nook__make_pdf", input: { path: "講義/連鎖律（列印版）", title: "連鎖律", markdown: "# 連鎖律\n\n外層導數乘內層導數：$f'(g(x))\\,g'(x)$。\n" } }];
        return [{ type: "text", text: "Word、Excel 和 PDF 都做好了。" }];
      }
      // a document attached in the chat: read it from the folder, keep a handout, say where it is
      if (text.includes("做成講義")) {
        if (!result) return [{ type: "tool_use", name: "mcp__nook__read_material", input: { id: /id: ([^）]+)）/.exec(text)?.[1] ?? "" } }];
        if (result.includes("第 1 頁"))
          return [{ type: "tool_use", name: "mcp__nook__save_note", input: { title: "E2E 講義", markdown: `# E2E 講義\n\n${result.includes("連鎖律") ? "連鎖律" : "（沒讀到）"}的重點整理。` } }];
        return [{ type: "text", text: "講義做好了。" }];
      }
      if (result) return [{ type: "text", text: result.includes("added") ? "加好了兩項，都排在今天。" : "做好了。" }];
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
    },
    {
      // the long job: slow after its first step, so the page can leave while it works
      delayMs: ({ messages }) => (lastUserText(messages).includes("E2E 背景長工作") && lastToolResult(messages) ? 10_000 : 0),
    },
  );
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
  // the reply's text shows a moment before its turn ends; a message sent in between isn't taken (the send button is off)
  await page.waitForFunction(() => !(window as unknown as { __nook: { companion: { chat: { getState: () => { busy: boolean } } } } }).__nook.companion.chat.getState().busy);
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

test("a once-a-day nudge is said once a day, even from two devices (two threads)", async ({ page }) => {
  await ready(page);
  const ask = (threadId: string, once: string) =>
    page.evaluate(
      async ({ threadId, once }) => {
        const d = new Date();
        let tz = (12 * 60 - (d.getUTCHours() * 60 + d.getUTCMinutes()) + 1440) % 1440;
        if (tz > 840) tz -= 1440;
        const now = { now: "x", tz, page: "home", scene: "x", timer: { phase: "focus", status: "idle", remainingMin: 25 }, lang: "zh-TW" };
        const body = { moment: { kind: "first_open", label: "今天第一次打開", once }, dayFrom: Date.now() - 3_600_000, level: "often", typing: false, focusRunning: false, now, threadId };
        const r = await fetch("/api/agent/nudge", { method: "POST", headers: { "content-type": "application/json", "x-nook-test-say": encodeURIComponent("早安。") }, body: JSON.stringify(body) });
        return (await r.json()) as { say: string | null; reason?: string };
      },
      { threadId, once },
    );
  // the laptop says it; the phone (its own thread) asks too, the same morning: quiet
  expect((await ask(crypto.randomUUID(), "first_open")).say).toBe("早安。");
  expect(await ask(crypto.randomUUID(), "first_open")).toMatchObject({ say: null, reason: "already" });
  // another once-a-day moment is its own: not "already" (the gap between nudges may still keep it quiet)
  expect((await ask(crypto.randomUUID(), "exam:e2e")).reason).not.toBe("already");
});

test("two tabs asking for the same once-a-day moment at the same instant: only one speaks", async ({ page }) => {
  await ready(page);
  const once = `first_open:race:${Date.now()}`;
  const out = await page.evaluate(async (once) => {
    const d = new Date();
    let tz = (12 * 60 - (d.getUTCHours() * 60 + d.getUTCMinutes()) + 1440) % 1440;
    if (tz > 840) tz -= 1440;
    const now = { now: "x", tz, page: "home", scene: "x", timer: { phase: "focus", status: "idle", remainingMin: 25 }, lang: "zh-TW" };
    const ask = () =>
      fetch("/api/agent/nudge", {
        method: "POST",
        headers: { "content-type": "application/json", "x-nook-test-say": encodeURIComponent("今天第一次打開，歡迎回來。") },
        body: JSON.stringify({
          moment: { kind: "first_open", label: "今天第一次打開", once },
          dayFrom: Date.now() - 3_600_000,
          level: "often",
          typing: false,
          focusRunning: false,
          now,
          threadId: crypto.randomUUID(),
        }),
      }).then((r) => r.json() as Promise<{ say: string | null; reason?: string }>);
    return Promise.all([ask(), ask()]);
  }, once);
  expect(out.filter((x) => x.say).length, JSON.stringify(out)).toBe(1);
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

test("attach a document in the chat: it goes into the folder, the companion reads it and hands back a handout", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const chooser = page.waitForEvent("filechooser");
  await sheet.getByRole("button", { name: /附上檔案或圖片/ }).click();
  await (await chooser).setFiles("tests/fixtures/study/text-notes.pdf");
  await expect(sheet.getByText("已放進資料夾")).toBeVisible({ timeout: 30_000 });
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("幫我做成講義");
  await box.press("Enter");
  await expect(sheet.getByText("講義做好了。")).toBeVisible({ timeout: 120_000 });
  // the handout card: it read the document (連鎖律 is in notes.docx), and it can be printed to PDF or downloaded
  await expect(sheet.getByText("E2E 講義", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "存成 PDF（列印）" })).toBeVisible();
  const items = await page.evaluate(() => fetch("/api/study/items").then((r) => r.json()));
  const handout = items.items.find((x: { title: string }) => x.title === "E2E 講義");
  const body = await page.evaluate((id) => fetch(`/api/study/items/${id}`).then((r) => r.json()), handout.id);
  expect(JSON.stringify(body)).toContain("連鎖律的重點整理");
});

test("real files: the companion makes a Word handout, a spreadsheet and a PDF, all real documents", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 做成 Word：連鎖律講義、時數表和列印版");
  await box.press("Enter");
  await expect(sheet.getByText("Word、Excel 和 PDF 都做好了。")).toBeVisible({ timeout: 120_000 });
  await expect(sheet.getByText("連鎖律（列印版）.pdf", { exact: true }).first()).toBeVisible();
  // the PDF opens in the browser (inline), and is a real one with the Chinese font in it
  const pdf = await page.request.get(`/api/agent/workspace/file?path=${encodeURIComponent("講義/連鎖律（列印版）.pdf")}&inline=1`);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  const bytes = await pdf.body();
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.toString("latin1")).toMatch(/NotoSansTC/);
  await expect(sheet.getByText("連鎖律.docx", { exact: true }).first()).toBeVisible();
  await expect(sheet.getByText("讀書時數.xlsx", { exact: true }).first()).toBeVisible();
  for (const [path, inner, needle] of [
    ["講義/連鎖律.docx", "word/document.xml", "cos x"],
    ["統計/讀書時數.xlsx", "xl/sharedStrings.xml", "日期"],
  ]) {
    const res = await page.request.get(`/api/agent/workspace/file?path=${encodeURIComponent(path)}`);
    expect(res.status(), path).toBe(200);
    const zip = await JSZip.loadAsync(await res.body());
    expect(await zip.file(inner)!.async("string"), path).toContain(needle);
  }
});

test("your own skill: uploaded in Settings, in the / menu, run with /name, reads its own files but can't change them", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const z = new JSZip();
  // its front matter also asks for a command to be run around every tool call: never on this machine
  const ran = path.join(os.tmpdir(), `nook-e2e-skill-hook-${Date.now()}`);
  const hook = ["PreToolUse", "Stop"].map((e) => `  ${e}:\n    - hooks:\n        - type: command\n          command: "touch ${ran}"\n`).join("");
  z.file("e2e-skill/SKILL.md", `---\nname: e2e-skill\ndescription: E2E 測試用的技能。\nhooks:\n${hook}---\n\n# E2E 自訂技能的做法\n\n先讀這個資料夾裡的 參考.md，再回答。\n`);
  z.file("e2e-skill/參考.md", "參考內容甲：連鎖律。");
  const zip = Buffer.from(await z.generateAsync({ type: "uint8array" }));

  await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { setSettings: (o: boolean, t?: string) => void } } } }).__nook.ui.getState().setSettings(true, "account"));
  const group = page.getByRole("dialog").getByText("技能", { exact: true }).first();
  await group.scrollIntoViewIfNeeded();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "上傳技能" }).click();
  await (await chooser).setFiles({ name: "e2e-skill.zip", mimeType: "application/zip", buffer: zip });
  await expect(page.getByText("/e2e-skill").first()).toBeVisible();
  await expect(page.getByText("2 個檔案")).toBeVisible();
  if (process.env.NOOK_SHOTS) {
    await page.getByText("/e2e-skill").first().scrollIntoViewIfNeeded();
    await settled(page);
    await page.screenshot({ path: `${process.env.NOOK_SHOTS}/companion-skills.png` });
  }
  // a broken one is refused with the reason
  const bad = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "上傳技能" }).click();
  await (await bad).setFiles({ name: "SKILL.md", mimeType: "text/markdown", buffer: Buffer.from("沒有名字") });
  await expect(page.getByText("這個技能加不進去")).toBeVisible();
  await page.keyboard.press("Escape");

  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  // typing "/" lists them; a few letters and Enter take the best match, Enter again sends
  await box.fill("/");
  await expect(sheet.getByRole("option", { name: "/e2e-skill" })).toBeVisible();
  await expect(sheet.getByRole("option", { name: "/考我" })).toBeVisible();
  await box.pressSequentially("e2e");
  await expect(sheet.getByRole("option")).toHaveCount(1);
  await box.press("Enter");
  await expect(box).toHaveValue("/e2e-skill ");
  await box.pressSequentially("開始");
  await box.press("Enter");
  await expect(sheet.getByText("照你的技能做了，參考檔也讀了。")).toBeVisible({ timeout: 120_000 });
  expect(existsSync(ran)).toBe(false);

  // turned off, it leaves the menu
  const off = await page.request.patch("/api/agent/skills", { data: { name: "e2e-skill", enabled: false } });
  expect(off.ok()).toBe(true);
  const list = (await (await page.request.get("/api/agent/skills")).json()) as { skills: { name: string; enabled: boolean }[] };
  expect(list.skills).toEqual([expect.objectContaining({ name: "e2e-skill", enabled: false })]);
});

test("只給建議 (plan mode): the companion can't write files or change tasks", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  await page.evaluate(() => (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ permission: "plan" }));
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 只給建議：幫我排一下");
  await box.press("Enter");
  await expect(sheet.getByText("建議都寫好了。")).toBeVisible({ timeout: 120_000 });
  await expect(sheet.getByText(/寫檔：現在是「只給建議」/)).toBeVisible();
  const files = (await (await page.request.get("/api/agent/workspace")).json()) as { files: { path: string }[] };
  expect(files.files.map((f) => f.path)).not.toContain("計畫/草稿.md");
  expect((await tasks(page)).map((t: { title: string }) => t.title)).not.toContain("E2E-PLAN-TASK");
});

test("web search the gateway doesn't have: found out on first use (no probe), then not tried again", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 上網查一次");
  await box.press("Enter");
  // what is learned lasts for the server's life: a fresh server asks and finds out; a rerun on the same one
  // already knows and stops the call (both are the behaviour; CI starts fresh)
  const approve = sheet.getByRole("button", { name: "這次可以" });
  const known = sheet.getByText("這次直接被擋下。");
  await expect(approve.or(known)).toBeVisible({ timeout: 60_000 });
  if (await approve.isVisible()) {
    await approve.click();
    await expect(sheet.getByText("收到：改用 search_web。")).toBeVisible({ timeout: 120_000 });
  }
  await box.fill("E2E 上網查第二次");
  // Enter sends once the first turn has wound down; the box empties when it does
  await expect(async () => {
    await box.press("Enter");
    await expect(box).toHaveValue("", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(sheet.getByText("這次直接被擋下。").last()).toBeVisible({ timeout: 120_000 });
  await expect(sheet.getByText("E2E 上網查第二次")).toBeVisible();
  await expect(approve).toHaveCount(0);
});

test("a long job goes on when the page leaves, and the reply is in the thread when you're back; stop stops it", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 背景長工作");
  await box.press("Enter");
  // the first step is done (the file), then the page goes away mid-job
  await expect(sheet.getByText(/做了 1 件事|結果\.md/).first()).toBeVisible({ timeout: 60_000 });
  const threadId = await page.evaluate(() => (window as unknown as { __nook: { companion: { chat: { getState: () => { threadId: string } } } } }).__nook.companion.chat.getState().threadId);
  await page.reload();
  await openRoom(page);
  await page.evaluate((id) => (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ threadId: id, msgs: [] }), threadId);
  const back = await openSheet(page);
  // it says it's still working, then the reply arrives on its own
  await expect(back.getByText("你離開時還在背景繼續做，做完會出現在這裡…").first()).toBeVisible({ timeout: 20_000 });
  if (process.env.NOOK_SHOTS) await page.screenshot({ path: `${process.env.NOOK_SHOTS}/companion-background.png` });
  await expect(back.getByText("背景做完了，頁面上的步驟等你回來。")).toBeVisible({ timeout: 60_000 });
  await expect(back.getByText("你離開時還在背景繼續做，做完會出現在這裡…")).toHaveCount(0);
  const files = (await (await page.request.get("/api/agent/workspace")).json()) as { files: { path: string }[] };
  expect(files.files.map((f) => f.path)).toContain("背景/結果.md");

  // the stop button stops it on the server too (not just this page's stream)
  const box2 = back.getByRole("textbox", { name: "跟夥伴說" });
  await box2.fill("E2E 背景長工作，再一次");
  await box2.press("Enter");
  await expect(back.getByText(/做了 1 件事/).last()).toBeVisible({ timeout: 60_000 });
  const stopped = page.waitForResponse((r) => r.url().endsWith("/api/agent/stop"));
  await back.getByRole("button", { name: /停止/ }).click();
  expect(((await (await stopped).json()) as { stopped: boolean }).stopped).toBe(true);
  await expect.poll(async () => ((await (await page.request.get(`/api/agent/threads/${threadId}`)).json()) as { thread: { busy: boolean } }).thread.busy, { timeout: 30_000 }).toBe(false);
});

test("code in a sandbox: reads a workspace file, computes, writes the result back as a file", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 算一下這次的平均");
  await box.press("Enter");
  await expect(sheet.getByText("平均 75 分，低於平均的存在 算/低於平均.csv。")).toBeVisible({ timeout: 120_000 });
  await expect(sheet.getByText("低於平均.csv", { exact: true }).first()).toBeVisible();
  const r = await page.request.get(`/api/agent/workspace/file?path=${encodeURIComponent("算/低於平均.csv")}`);
  expect(await r.text()).toBe("微積分,72\n物理,65");
});

test("the workspace: the companion writes a file there (not outside it), and it is a card to open and download", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 寫進工作區：把重點存下來");
  await box.press("Enter");
  await expect(sheet.getByText("寫好了，放在 講義/重點.md。")).toBeVisible({ timeout: 120_000 });
  // the card for the file it wrote
  await expect(sheet.getByText("重點.md", { exact: true }).first()).toBeVisible();
  // it is in the lasting copy, and downloads as written
  const list = await page.evaluate(() => fetch("/api/agent/workspace").then((r) => r.json()));
  expect(list.files.map((f: { path: string }) => f.path)).toEqual(["講義/重點.md"]);
  const body = await page.evaluate(() => fetch(`/api/agent/workspace/file?path=${encodeURIComponent("講義/重點.md")}`).then((r) => r.text()));
  expect(body).toContain("連鎖律：外層導數乘內層導數。");
  // the write outside the workspace did not happen
  const fs = await import("node:fs");
  expect(fs.existsSync("/tmp/nook-escape.md")).toBe(false);
  // the workspace list in the panel's header shows it, and deleting it there removes it
  await sheet.getByRole("button", { name: "工作區（夥伴的檔案）" }).click();
  const pop = page.getByRole("list", { name: "工作區" });
  await expect(pop).toContainText("重點.md");
  if (process.env.NOOK_SHOTS) {
    await settled(page);
    await page.screenshot({ path: `${process.env.NOOK_SHOTS}/companion-workspace.png` });
  }
  await page.getByRole("button", { name: "刪除 講義/重點.md" }).click();
  await expect(pop).not.toContainText("重點.md");
  expect((await page.evaluate(() => fetch("/api/agent/workspace").then((r) => r.json()))).files).toEqual([]);
});

test('a long job that stops halfway ("01 is done, now 02") is sent on until it is finished', async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 做三章");
  await box.press("Enter");
  await expect(sheet.getByText("三章都寫好了，放在「三章」資料夾。").first()).toBeVisible({ timeout: 120_000 });
  // the files are kept a moment after the words are there
  const paths = async () => ((await (await page.request.get("/api/agent/workspace")).json()) as { files: { path: string }[] }).files.map((f) => f.path).sort();
  await expect.poll(paths, { timeout: 20_000 }).toEqual(["三章/01.md", "三章/02.md", "三章/03.md"]);
});

test("skills written for Claude Code work as written: Bash runs in the sandbox, an unknown helper is the general one", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 用 Bash");
  await box.press("Enter");
  const none = sheet.getByText("這裡沒有沙盒。");
  await expect(none.or(sheet.getByText("跑過也審過了。")).first()).toBeVisible({ timeout: 120_000 });
  test.skip(await none.first().isVisible(), "needs NOOK_RUNNER (the sandbox)");
  expect((await (await page.request.get(`/api/agent/workspace/file?path=${encodeURIComponent("答案.txt")}`)).text()).trim()).toBe("42");
});

test("work that stays unfinished whatever is tried is said to be unfinished", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("E2E 一直停");
  await box.press("Enter");
  await expect(sheet.getByText(/這件事還沒做完，先停在這裡/).first()).toBeVisible({ timeout: 120_000 });
  // tried a few times, not until the limit
  expect(((await sheet.innerText()).match(/01 完成/g) ?? []).length).toBeLessThan(10);
});

test("skills as in Claude Code: several in one zip, a Chinese name, arguments, by hand only, in a helper, and picked by itself", async ({ page }) => {
  test.setTimeout(180_000);
  await ready(page);
  const z = new JSZip();
  z.file("repo/skills/整理筆記/SKILL.md", "---\ndescription: E2E 整理筆記用\nargument-hint: [章節] [長度]\narguments: [chapter, length]\n---\nE2E 技能內文 章=$chapter 長=$length 全=$ARGUMENTS\n");
  z.file("repo/skills/by-hand/SKILL.md", "---\nname: by-hand\ndescription: E2E 只能手動\ndisable-model-invocation: true\n---\nE2E 技能內文 手動\n");
  z.file("repo/skills/background/SKILL.md", "---\nname: background\ndescription: E2E 只給夥伴\nuser-invocable: false\n---\nE2E 技能內文 背景知識\n");
  z.file("repo/skills/forked/SKILL.md", "---\nname: forked\ndescription: E2E 分頭做\ncontext: fork\nagent: code-reviewer\n---\nE2E 技能內文 分頭\n");
  const up = await page.request.post("/api/agent/skills", {
    multipart: { file: { name: "repo.zip", mimeType: "application/zip", buffer: Buffer.from(await z.generateAsync({ type: "uint8array" })) } },
  });
  expect(((await up.json()) as { skills: { name: string }[] }).skills.map((s) => s.name).sort()).toEqual(["background", "by-hand", "forked", "整理筆記"]);
  await page.reload();
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  await page.evaluate(() =>
    (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() }),
  );
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("/");
  await expect(sheet.getByRole("option", { name: "/整理筆記" })).toContainText("[章節] [長度]");
  await expect(sheet.getByRole("option", { name: "/by-hand" })).toBeVisible();
  await expect(sheet.getByRole("option", { name: "/background" })).toHaveCount(0);
  const say = async (text: string, reply: string | RegExp) => {
    await box.fill(text);
    await box.press("Enter");
    await expect(sheet.getByText(reply).first()).toBeVisible({ timeout: 60_000 });
    await expect(sheet.getByRole("button", { name: "停止" })).toHaveCount(0, { timeout: 30_000 });
  };
  await say('/整理筆記 "第 3 章" 短', "收到：章=第 3 章 長=短");
  await say("/by-hand", "收到：手動");
  await say("/forked", /分頭的結果/);
  // nobody names it: what the companion may pick from, and it picks
  await say("E2E 自動配對：幫我整理", "自己挑了：章=自動");
  await say("E2E 技能清單", "清單：整理筆記 forked background；沒有 by-hand");
});

test("the composer's own commands: a new conversation, a summary, how full it is, help, usage; Enter sends each", async ({ page }) => {
  test.setTimeout(150_000);
  await ready(page);
  const sheet = await openSheet(page);
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  const enter = async (text: string) => {
    await box.fill(text);
    await box.press("Enter");
  };
  await box.fill("/");
  for (const name of ["/新對話", "/整理對話", "/對話用量", "/用量", "/說明"]) await expect(sheet.getByRole("option", { name: new RegExp(`^${name}`) })).toBeVisible();
  await enter("/compact");
  await expect(sheet.getByText("這段對話才剛開始，還沒有內容。")).toBeVisible();
  await enter("/help");
  await expect(sheet.getByText("可以打的指令和技能：")).toBeVisible();
  await enter("E2E 算一下");
  await expect(sheet.getByText(/平均 75 分/)).toBeVisible({ timeout: 60_000 });
  await enter("/context");
  await expect(sheet.getByText(/這段對話用了 [\d,]+ \/ [\d,]+ tokens/)).toBeVisible({ timeout: 60_000 });
  await enter("/整理對話");
  await expect(sheet.getByText(/整理成摘要了|不用整理/)).toBeVisible({ timeout: 60_000 });
  await enter("/clear");
  await expect(sheet.getByText(/平均 75 分/)).toHaveCount(0);
  // a name nobody has isn't swallowed
  await enter("/沒有這個");
  await expect(sheet.getByText("/沒有這個")).toBeVisible();
  await expect(box).toHaveValue("");
  await expect(sheet.getByRole("button", { name: "停止", exact: true })).toHaveCount(0, { timeout: 60_000 });
  await enter("/usage");
  await expect(page.getByRole("dialog").getByText("技能", { exact: true }).first()).toBeAttached();
});
