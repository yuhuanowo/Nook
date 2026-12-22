import { ensureAdmin } from "./admin-grant";
import { expect, test, type Page } from "./fixtures";
import type { Server } from "node:http";
import { openRoom, signUp, settled } from "./helpers";
import { lastUserText, startScriptedModel } from "./scripted-model";

/*
 * Bring your own key, and the companion's admin settings.
 * A scripted gateway on 127.0.0.1:3198 stands in for someone's own Anthropic-compatible gateway
 * (needs NOOK_CALDAV_ALLOW_PRIVATE=1 in development: it's a local address). The admin is
 * e2e-admin@example.com, which the dev server lists in NOOK_ADMIN_EMAILS.
 */

const PORT = 3198;
/** Nook's own gateway in CI (ANTHROPIC_BASE_URL there) */
const SITE_PORT = 3197;
const KEY = "sk-own-test-key-7781";
const SHOT = process.env.NOOK_SHOTS;
let gw: Server;
const seen: { method: string; path: string; key: string; model?: string; maxTokens?: number; thinking?: string; effort?: string }[] = [];

test.beforeAll(async () => {
  gw = await startScriptedModel(PORT, ({ messages }) => [{ type: "text", text: `用你的金鑰回答：${lastUserText(messages) ?? ""}` }], {
    key: KEY,
    models: [
      { id: "byok-sonnet-1", display_name: "BYOK Sonnet", max_input_tokens: 400_000, max_tokens: 96_000, thinking: true },
      { id: "byok-haiku-1", display_name: "BYOK Haiku" },
    ],
    seen,
  });
});
test.afterAll(async () => {
  await new Promise((r) => gw.close(r));
});

async function openAccount(page: Page) {
  await page
    .getByRole("button", { name: /帳號：/ })
    .first()
    .click();
  const d = page.getByRole("dialog");
  await expect(d.getByText("用自己的金鑰", { exact: true })).toBeVisible({ timeout: 20_000 });
  return d;
}

for (const tag of ["", " @phone"])
  test(`a student adds their own key and the companion runs on it${tag}`, async ({ page }) => {
    test.setTimeout(240_000);
    const p = tag ? "phone-" : "";
    await openRoom(page);
    const email = await signUp(page, "自帶金鑰");
    test.skip(!email, "needs DATABASE_URL and email sign-in");
    await page.reload();
    await openRoom(page);
    const d = await openAccount(page);
    const group = d;

    await d.getByLabel("閘道網址（相容 Anthropic Messages API）").fill(`http://127.0.0.1:${PORT}`);
    await d.getByLabel(/^API 金鑰/).fill("sk-wrong-0000");
    await d.getByRole("button", { name: "測試連線" }).click();
    await expect(d.getByText(/金鑰被拒絕了/)).toBeVisible({ timeout: 20_000 });
    await d.getByLabel(/^API 金鑰/).fill(KEY);
    await d.getByRole("button", { name: "測試連線" }).click();
    await expect(d.getByText("連上了，有 2 個聊天模型", { exact: false })).toBeVisible({ timeout: 20_000 });
    if (SHOT) {
      await d.getByRole("button", { name: "測試連線" }).scrollIntoViewIfNeeded();
      await group.screenshot({ path: `${SHOT}/${p}byok-test.png` });
    }
    await d.getByRole("button", { name: "儲存並使用" }).click();
    await expect(d.getByText("••••7781")).toBeVisible({ timeout: 20_000 });
    if (SHOT) {
      await d.getByText("••••7781").scrollIntoViewIfNeeded();
      await group.screenshot({ path: `${SHOT}/${p}byok-saved.png` });
    }

    // the key never comes back to the page
    const state = await page.evaluate(() => fetch("/api/agent/byok").then((r) => r.text()));
    expect(state).not.toContain(KEY);
    expect(state).toContain("••••7781");

    // their own models, no Nook quota
    const status = await page.evaluate(() => fetch("/api/agent/status").then((r) => r.json()));
    expect(status.keySource).toBe("own");
    expect(status.limit).toBeNull();
    expect(status.models.map((m: { id: string }) => m.id)).toEqual(["byok-sonnet-1", "byok-haiku-1"]);

    await page.keyboard.press("Escape");
    await page.evaluate(() =>
      (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: "", msgs: [], threadId: crypto.randomUUID() }),
    );
    await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
    const sheet = page.locator("#nook-companion");
    await expect(sheet.getByRole("button", { name: "選模型" })).toContainText("BYOK Sonnet", { timeout: 20_000 });
    const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
    await box.fill("你好");
    await box.press("Enter");
    await expect(sheet.getByText("用你的金鑰回答：你好")).toBeVisible({ timeout: 90_000 });
    await expect(sheet.getByRole("button", { name: "停止" })).toHaveCount(0, { timeout: 30_000 });
    if (SHOT) await sheet.screenshot({ path: `${SHOT}/${p}byok-turn.png` });
    // every request to their gateway carried their key
    expect(seen.filter((s) => s.path.startsWith("/v1/messages")).every((s) => s.key === KEY)).toBe(true);
    // and asked for as much as the model can write, not the SDK's 32,000 for a model it doesn't know
    expect(seen.some((s) => s.model === "byok-sonnet-1" && s.maxTokens === 96_000)).toBe(true);
    // the thinking menu is what the gateway is told: off is off (a model that thinks by default is told so), and each level
    const last = () => seen.filter((s) => s.model === "byok-sonnet-1" && s.maxTokens === 96_000).at(-1);
    expect(last()).toMatchObject({ thinking: "adaptive", effort: "medium" });
    for (const [level, sent, key] of [
      ["關閉", { thinking: "disabled" }, "Home"],
      ["最高", { thinking: "adaptive", effort: "max" }, "End"],
    ] as const) {
      await sheet.getByRole("button", { name: /^思考：/ }).click();
      await page.getByRole("slider", { name: "思考強度" }).press(key);
      await page.keyboard.press("Escape");
      await box.fill(`思考${level}`);
      await box.press("Enter");
      await expect(sheet.getByText(`用你的金鑰回答：思考${level}`)).toBeVisible({ timeout: 90_000 });
      expect(last()).toMatchObject(sent);
      await expect(sheet.getByRole("button", { name: "停止" })).toHaveCount(0, { timeout: 30_000 });
    }

    // usage: their key, by model
    await page.keyboard.press("Escape");
    const d2 = await openAccount(page);
    const usage = d2.getByRole("list", { name: "你的金鑰用量" });
    await expect(usage).toContainText("byok-sonnet-1", { timeout: 20_000 });
    if (SHOT) {
      await usage.scrollIntoViewIfNeeded();
      await d2.screenshot({ path: `${SHOT}/${p}usage.png` });
    }

    // back to Nook's
    await d2.getByRole("switch", { name: "使用自己的金鑰" }).click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          fetch("/api/agent/status")
            .then((r) => r.json())
            .then((s) => s.keySource),
        ),
      )
      .toBe("nook");
    // remove
    await d2.getByRole("button", { name: "移除" }).click();
    await expect(d2.getByLabel(/^API 金鑰/)).toBeVisible();
  });

const ADMIN = "e2e-admin@example.com";
async function signInAdmin(page: Page) {
  expect(await ensureAdmin(page, ADMIN, "管理員")).toBe(true);
  const ok = await page.evaluate(async (email) => {
    const body = (b: object) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    const up = await fetch("/api/auth/sign-up/email", body({ email, password: "password123", name: "管理員" }));
    if (up.ok) return true;
    return (await fetch("/api/auth/sign-in/email", body({ email, password: "password123" }))).ok;
  }, ADMIN);
  expect(ok).toBe(true);
}

test("only admins reach the companion admin; an admin opens and closes a model", async ({ page }) => {
  test.setTimeout(180_000);
  await openRoom(page);
  const email = await signUp(page, "一般同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  for (const path of ["/api/admin/companion/settings", "/api/admin/companion/usage", "/api/admin/companion/users"]) expect(await page.evaluate((u) => fetch(u).then((r) => r.status), path)).toBe(403);

  await page.context().clearCookies();
  await openRoom(page);
  await signInAdmin(page);
  // CI points Nook's own gateway (ANTHROPIC_BASE_URL) at 127.0.0.1:3197, served here with three models;
  // locally it is whatever gateway .env.local names. Either way the list is read afresh with the
  // admin's reload button (it is otherwise kept for an hour, and an earlier test may have found nothing).
  const site = await startScriptedModel(SITE_PORT, () => [{ type: "text", text: "好" }], {
    models: [
      { id: "site-sonnet-1", display_name: "Site Sonnet" },
      { id: "site-haiku-1", display_name: "Site Haiku" },
      { id: "site-opus-1", display_name: "Site Opus" },
    ],
  });
  try {
    await adminModels(page);
  } finally {
    site.closeAllConnections();
    await new Promise((r) => site.close(r));
    // leave the server's list as the next tests expect it (asked again: without this gateway, nothing in CI)
    await page.evaluate(() => fetch("/api/admin/companion/settings?fresh=1"));
  }
});

async function adminModels(page: Page) {
  await page.goto("/admin?s=companion");
  await page.getByRole("button", { name: "重新讀取模型清單" }).click();
  await expect(page.getByText(/^閘道列出 \d+ 個模型$/)).toBeVisible({ timeout: 30_000 });
  const list = page.getByRole("switch", { name: /^開放 / });
  await expect(list.nth(1)).toBeVisible();
  // pick a model that isn't the default and close it
  const settings = await page.evaluate(() => fetch("/api/admin/companion/settings").then((r) => r.json()));
  const target = settings.gateway.find((m: { id: string }) => m.id !== settings.site.defaultModel);
  const sw = page.getByRole("switch", { name: `開放 ${target.label}（${target.id}）` });
  const wasAll = settings.site.models === null;
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          fetch("/api/agent/status")
            .then((r) => r.json())
            .then((s) => s.models.map((m: { id: string }) => m.id)),
        ),
      { timeout: 40_000 },
    )
    .not.toContain(target.id);
  if (SHOT) await page.screenshot({ path: `${SHOT}/admin-settings.png` });
  // put it back as it was
  await page.evaluate(
    (models) => fetch("/api/admin/companion/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ models }) }),
    wasAll ? null : settings.site.models,
  );
  await page
    .getByRole("radio", { name: "用量" })
    .or(page.getByRole("tab", { name: "用量" }))
    .or(page.getByRole("button", { name: "用量" }))
    .first()
    .click();
  await expect(page.getByText("讀書夥伴用量")).toBeVisible();
  await settled(page);
  if (SHOT) await page.screenshot({ path: `${SHOT}/admin-usage.png` });
}
