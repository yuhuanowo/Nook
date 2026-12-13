import { expect, test, type Page } from "@playwright/test";
import type { Server } from "node:http";
import { openRoom, signUp } from "./helpers";
import { lastUserText, startScriptedModel } from "./scripted-model";

/*
 * When the gateway is slow or failing, the reply says so — "閘道回應很慢，還在等…", "閘道沒有回應
 * （529），正在重試第 n 次…" — instead of a thinking timer that keeps growing. Scripted model:
 * "慢一點" waits 40 s before answering; "重試" fails twice with 529 before answering.
 * Needs the dev server with NOOK_AGENT_TEST_BASE_URL=http://127.0.0.1:3199.
 */

const PORT = 3199;
let model: Server;
let failures = 0;

test.beforeAll(async () => {
  model = await startScriptedModel(PORT, () => [{ type: "text", text: "好了，我在。" }], {
    delayMs: ({ messages }) => (lastUserText(messages).includes("慢一點") ? 40_000 : lastUserText(messages).includes("重試") ? 3000 : 0),
    failWith: ({ messages }) => (lastUserText(messages).includes("重試") && failures++ < 2 ? 529 : undefined),
  });
});
test.afterAll(async () => {
  await new Promise((r) => model?.close(r));
});

async function ask(page: Page, text: string) {
  await openRoom(page);
  const email = await signUp(page, "等待同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await page.reload();
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  await page.evaluate(() =>
    (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() }),
  );
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  // remember every status line the reply showed, however briefly (a quick retry is over in a second)
  await page.evaluate(() => {
    const w = window as unknown as { __seen: string[] };
    w.__seen = [];
    new MutationObserver(() => {
      const t = document.querySelector("#nook-companion")?.textContent ?? "";
      for (const m of t.match(/閘道[^。]*?…/g) ?? []) if (!w.__seen.includes(m)) w.__seen.push(m);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill(text);
  await box.press("Enter");
  return sheet;
}

test("a silent gateway is said to be slow", async ({ page }) => {
  test.setTimeout(120_000);
  const sheet = await ask(page, "慢一點回答");
  // the status line is a shimmer (its text sits in an sr-only copy), so look for it, not for "visible" text
  await expect(sheet.locator('[data-yunui="text-shimmer"]', { hasText: "閘道回應很慢，還在等…" }).first()).toBeAttached({ timeout: 38_000 });
  if (process.env.NOOK_SHOTS) await sheet.screenshot({ path: `${process.env.NOOK_SHOTS}/gateway-slow.png` });
  await expect(sheet.getByText("好了，我在。")).toBeVisible({ timeout: 60_000 });
  await expect(sheet.locator('[data-yunui="text-shimmer"]', { hasText: "閘道回應很慢" })).toHaveCount(0);
});

test("a failing gateway shows the retry", async ({ page }) => {
  test.setTimeout(120_000);
  failures = 0;
  const sheet = await ask(page, "重試看看");
  await expect(sheet.getByText("好了，我在。")).toBeVisible({ timeout: 90_000 });
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(
    seen.some((x) => /閘道沒有回應（529），正在重試第 \d 次…/.test(x)),
    JSON.stringify(seen),
  ).toBe(true);
});
