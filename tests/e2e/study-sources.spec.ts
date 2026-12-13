import { expect, test, type Page } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { openRoom, signUp } from "./helpers";
import { lastToolResult, lastUserText, startScriptedModel } from "./scripted-model";

/*
 * Research sources (B5), with the scripted model: the companion keeps a web page for the student
 * (after they say yes), it's cited under the answer, listed in 資料夾 → 來源, and found again by
 * the folder's search. A tiny page server on 127.0.0.1:3197 stands in for the web (development
 * allows a local address: NOOK_CALDAV_ALLOW_PRIVATE=1).
 * Needs the dev server with NOOK_AGENT_TEST_BASE_URL=http://127.0.0.1:3199 and a database.
 */

const PORT = 3199;
const WEB = 3197;
const PAGE_URL = `http://127.0.0.1:${WEB}/chain-rule`;
const SHOT = process.env.NOOK_SHOTS;
let model: Server;
let web: Server;

const HTML = `<!doctype html><html><head><title>連鎖律的直觀解釋</title></head><body><nav>選單</nav><article><h1>連鎖律的直觀解釋</h1>
<p>${"連鎖律說的是：合成函數的變化率，等於外層函數的變化率乘以內層函數的變化率。".repeat(6)}</p>
<p>舉例來說，(sin x²)' = cos(x²) · 2x，外層是 sin，內層是 x²。</p></article></body></html>`;

test.beforeAll(async () => {
  web = createServer((_req, res) => res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(HTML));
  await new Promise<void>((r) => web.listen(WEB, "127.0.0.1", () => r()));
  model = await startScriptedModel(PORT, ({ messages }) => {
    const result = lastToolResult(messages);
    if (result) return [{ type: "text", text: result.includes("saved") ? "存好了：連鎖律就是外層的導數乘內層的導數，例如 (sin x²)' = cos(x²)·2x。" : "好。" }];
    if (lastUserText(messages).includes("連鎖律")) return [{ type: "tool_use", name: "mcp__nook__save_source", input: { url: PAGE_URL, note: "連鎖律的直觀解釋和例子" } }];
    return [{ type: "text", text: "你好。" }];
  });
});
test.afterAll(async () => {
  await new Promise((r) => model?.close(r));
  await new Promise((r) => web?.close(r));
});

async function ready(page: Page) {
  await openRoom(page);
  const email = await signUp(page, "查資料同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await page.reload();
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  await page.evaluate(() =>
    (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() }),
  );
}

for (const tag of ["", " @phone"])
  test(`a page read for a question is kept as a cited source${tag}`, async ({ page }) => {
    test.setTimeout(150_000);
    const p = tag ? "phone-" : "";
    await ready(page);
    await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
    const sheet = page.locator("#nook-companion");
    const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
    await box.fill("幫我查一下連鎖律，好的資料存起來");
    await box.press("Enter");

    // it asks first (the server fetches the page)
    await expect(sheet.getByText("可以把網頁存成資料來源嗎？").first()).toBeVisible({ timeout: 60_000 });
    await sheet
      .getByRole("radio", { name: "這次可以" })
      .or(sheet.getByRole("button", { name: "這次可以" }))
      .first()
      .click();
    await sheet.getByRole("button", { name: "確定" }).click();
    await expect(sheet.getByText("存好了：連鎖律就是外層的導數乘內層的導數", { exact: false })).toBeVisible({ timeout: 60_000 });
    // cited under the answer
    await expect(sheet.getByText("連鎖律的直觀解釋").first()).toBeVisible();
    if (SHOT) await sheet.screenshot({ path: `${SHOT}/${p}source-cited.png` });

    // 資料夾 → 來源
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "資料夾（L）" }).click();
    const panel = page.locator("#nook-panel");
    await panel
      .getByRole("radio", { name: "來源" })
      .or(panel.getByRole("tab", { name: "來源" }))
      .or(panel.getByRole("button", { name: "來源" }))
      .first()
      .click();
    const row = panel.locator("li").filter({ hasText: "連鎖律的直觀解釋" }).first();
    await expect(row).toContainText("127.0.0.1");
    await expect(row).toContainText("連鎖律的直觀解釋和例子");
    if (SHOT) await panel.screenshot({ path: `${SHOT}/${p}sources-tab.png` });

    // found by the folder's search, as a web page
    await panel
      .getByRole("radio", { name: "資料" })
      .or(panel.getByRole("tab", { name: "資料" }))
      .or(panel.getByRole("button", { name: "資料" }))
      .first()
      .click();
    const hits = await page.evaluate(async () => (await (await fetch("/api/study/search?q=" + encodeURIComponent("合成函數的變化率"))).json()).hits as { name: string; url?: string }[]);
    expect(hits.some((h) => h.url?.includes("/chain-rule") && h.name.includes("連鎖律"))).toBe(true);
  });
