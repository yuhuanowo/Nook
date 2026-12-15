import { expect, test, type Browser, type Page } from "@playwright/test";
import { ensureAdmin } from "./admin-grant";
import { openRoom, settled } from "./helpers";

/*
 * /admin: only admins (NOOK_ADMIN_EMAILS has ADMIN below in the dev server's env) get in;
 * every action is audited; bans block sign-in; site settings reach the room.
 * Screenshots of every section go to NOOK_ADMIN_SHOTS when set.
 */
const ADMIN = "admin@nook.test";
const PASS = "password123";
const OUT = process.env.NOOK_ADMIN_SHOTS;

async function auth(page: Page, email: string, name: string) {
  // sign up, or sign in if the account is already there
  return page.evaluate(
    async ({ email, name, pass }) => {
      const body = (x: object) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(x) });
      const up = await fetch("/api/auth/sign-up/email", body({ email, password: pass, name }));
      if (up.ok) return up.status;
      return (await fetch("/api/auth/sign-in/email", body({ email, password: pass }))).status;
    },
    { email, name, pass: PASS },
  );
}
const fresh = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;

async function adminPage(browser: Browser, phone = false) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  expect(await ensureAdmin(page, ADMIN, "管理員")).toBe(true);
  expect(await auth(page, ADMIN, "管理員")).toBe(200);
  return page;
}
async function section(page: Page, key: string, heading: string) {
  await page.goto(`/admin?s=${key}`);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible({ timeout: 20_000 });
  // the section's data, not its skeleton
  await expect(page.locator("main [aria-busy=true]")).toHaveCount(0, { timeout: 20_000 });
  await settled(page);
}

/** Every card / table inside the section fits its box: no horizontal overflow, no clipped text. */
async function fits(page: Page) {
  const over = await page.evaluate(() =>
    [document.querySelector("main"), ...document.querySelectorAll<HTMLElement>("main .card")]
      .filter((e): e is HTMLElement => !!e)
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => (e.textContent ?? "").slice(0, 40)),
  );
  expect(over, "overflowing boxes").toEqual([]);
}
/** The drawer has finished sliding in and sits fully inside the window. */
async function drawerSettled(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect
    .poll(async () => {
      const b = await dialog.boundingBox();
      const vw = page.viewportSize()!.width;
      return !!b && b.x >= 0 && b.x + b.width <= vw + 0.5;
    })
    .toBe(true);
  await settled(page);
}

test.describe("admin", () => {
  test.setTimeout(120_000);

  test("a non-admin gets a 404 page and 403 from every admin API", { tag: "@smoke" }, async ({ page }) => {
    await openRoom(page);
    expect(await auth(page, fresh(), "路人")).toBe(200);
    const r = await page.goto("/admin");
    expect(r?.status()).toBe(404);
    await expect(page.getByText("窩 Nook 管理")).toHaveCount(0);
    for (const p of ["overview", "users", "community", "storage", "settings", "system", "audit"]) {
      const s = await page.evaluate(async (p) => (await fetch(`/api/admin/${p}`)).status, p);
      expect(s, p).toBe(403);
    }
    const patch = await page.evaluate(
      async () => (await fetch("/api/admin/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ registrationOpen: false }) })).status,
    );
    expect(patch).toBe(403);
    expect(await page.evaluate(async () => (await (await fetch("/api/admin/whoami")).json()).admin)).toBe(false);
  });

  test("every section renders for an admin", async ({ browser }) => {
    const page = await adminPage(browser);
    for (const [key, h] of [
      ["overview", "總覽"],
      ["users", "使用者"],
      ["community", "讀書房與社群"],
      ["storage", "內容與儲存"],
      ["companion", "讀書夥伴"],
      ["settings", "網站設定"],
      ["system", "系統"],
      ["audit", "稽核紀錄"],
    ] as const) {
      await section(page, key, h);
      await fits(page);
      if (OUT) await page.screenshot({ path: `${OUT}/desktop-${key}.png`, fullPage: true });
    }
    // the account pane offers the way in
    await page.goto("/");
    await openRoom(page);
    await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { setSettings: (o: boolean, t?: string) => void } } } }).__nook.ui.getState().setSettings(true, "account"));
    await expect(page.getByRole("button", { name: "管理後台" })).toBeVisible({ timeout: 20_000 });
  });

  test("ban blocks sign-in, unban restores it, and both are audited", { tag: "@smoke" }, async ({ browser }) => {
    const victim = fresh();
    const other = await (await browser.newContext()).newPage();
    await other.goto("/");
    expect(await auth(other, victim, "被停用的人")).toBe(200);

    const page = await adminPage(browser);
    await section(page, "users", "使用者");
    const rows = page.locator("main tbody tr");
    await expect.poll(() => rows.count()).toBeGreaterThan(1);
    await page.getByRole("searchbox").or(page.getByLabel("找使用者")).first().fill(victim);
    // searching narrows the list to that one person
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute("data-user", victim);
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-users-search.png` });
    await page.locator(`[data-user="${victim}"]`).click();
    await expect(page.locator(`[data-user-detail="${victim}"]`)).toBeVisible();
    await drawerSettled(page);
    expect((await page.getByRole("dialog").boundingBox())!.width).toBeGreaterThanOrEqual(470);
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-user-drawer.png` });
    await page.getByRole("button", { name: "停用", exact: true }).click();
    await page.getByLabel("原因（會顯示給他）").fill("測試停用");
    await page.getByRole("dialog").getByRole("button", { name: "停用", exact: true }).click();
    await expect(page.locator(`[data-user-detail="${victim}"]`).getByText("停用中：測試停用")).toBeVisible();

    // their session is gone and a new sign-in is refused
    expect(await other.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user ?? null)).toBeNull();
    const refused = await other.evaluate(
      async ({ email, pass }) => {
        const r = await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: pass }) });
        return { status: r.status, body: await r.text() };
      },
      { email: victim, pass: PASS },
    );
    expect(refused.status).toBe(403);
    expect(refused.body).toContain("停用");

    await page.getByRole("button", { name: "恢復", exact: true }).click();
    await expect(page.locator(`[data-user-detail="${victim}"]`).getByText("停用中")).toHaveCount(0);
    expect(await auth(other, victim, "被停用的人")).toBe(200);

    await section(page, "audit", "稽核紀錄");
    await expect(page.locator('[data-audit="user.ban"]').filter({ hasText: victim }).first()).toBeVisible();
    await expect(page.locator('[data-audit="user.unban"]').filter({ hasText: victim }).first()).toBeVisible();
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-audit-after.png`, fullPage: true });
  });

  test("settings persist; the announcement reaches the room; closed registration refuses sign-ups", async ({ browser }) => {
    const page = await adminPage(browser);
    await section(page, "settings", "網站設定");
    const text = `期末考週公告 ${Date.now()}`;
    await page.getByLabel("公告內容").fill(text);
    await page.getByRole("button", { name: "發布" }).first().click();
    await expect(page.getByRole("button", { name: "撤下" }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("公告內容")).toHaveValue(text, { timeout: 20_000 });

    const visitor = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await openRoom(visitor);
    await expect(visitor.locator("[data-site-notice]").getByText(text)).toBeVisible({ timeout: 20_000 });
    if (OUT) await visitor.screenshot({ path: `${OUT}/room-announcement.png` });

    await page.getByRole("switch", { name: "開放註冊" }).click();
    await expect(page.getByRole("switch", { name: "開放註冊" })).toHaveAttribute("aria-checked", "false");
    const refused = await visitor.evaluate(
      async (email) =>
        (await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", name: "新來的" }) })).status,
      fresh(),
    );
    expect(refused).toBe(403);
    expect(await visitor.evaluate(async () => (await (await fetch("/api/auth-status")).json()).registration)).toBe(false);

    // put things back
    await page.getByRole("switch", { name: "開放註冊" }).click();
    await expect(page.getByRole("switch", { name: "開放註冊" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "撤下" }).first().click();
    await expect(page.getByRole("button", { name: "撤下" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByLabel("公告內容")).toHaveValue("", { timeout: 20_000 });
    await section(page, "audit", "稽核紀錄");
    await expect(page.locator('[data-audit="settings.update"]').first()).toBeVisible();
  });

  test("email sign-up has its own switch: off, the form offers only sign-in and the server refuses a new account", { tag: "@smoke" }, async ({ browser }) => {
    const page = await adminPage(browser);
    await section(page, "settings", "網站設定");
    const sw = page.getByRole("switch", { name: "用 Email 註冊" });
    // this server has no mail (NOOK_EMAIL_SIGNUP=1 opens it): the row says so and why it matters
    await expect(page.getByText("沒有設定寄信").first()).toBeVisible();
    await expect(page.getByText(/任何人都能用別人的 Email 註冊/)).toBeVisible();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    if (OUT)
      await page
        .getByRole("switch", { name: "用 Email 註冊" })
        .locator("xpath=ancestor::*[contains(@class,'rounded')][1]")
        .screenshot({ path: `${OUT}/admin-email-signup.png` });
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    try {
      const visitor = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      await openRoom(visitor);
      expect(await visitor.evaluate(async () => (await (await fetch("/api/auth-status")).json()).emailSignUp)).toBe(false);
      const r = await visitor.evaluate(
        async (email) =>
          (
            await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", name: "新來的" }) })
          ).json(),
        fresh(),
      );
      expect(r.code).toBe("EMAIL_SIGN_UP_CLOSED");
      // the sign-in form: email sign-in is there, the way to a new account by email is not
      await visitor.getByRole("button", { name: /登入，跨裝置同步/ }).click();
      await expect(visitor.getByRole("button", { name: "登入", exact: true })).toBeVisible();
      await expect(visitor.getByRole("button", { name: "註冊", exact: true })).toHaveCount(0);
      // sign-in itself still works for an account that exists
      expect(await visitor.evaluate(async () => (await (await fetch("/api/auth-status")).json()).email)).toBe(true);
    } finally {
      await sw.click();
      await expect(sw).toHaveAttribute("aria-checked", "true");
    }
  });

  test("closing a live room sends its members back to their own room", async ({ browser }) => {
    const member = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await member.goto("/");
    const code = await member.evaluate(async () => ((await (await fetch("/api/rooms", { method: "POST" })).json()) as { code: string }).code);
    await openRoom(member, `/r/${code}`);
    const page = await adminPage(browser);
    await section(page, "community", "讀書房與社群");
    const row = page.locator(`[data-room="${code}"]`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-community-live.png`, fullPage: true });
    await row.getByRole("button", { name: "關閉" }).click();
    await expect(row).toHaveCount(0);
    await expect(member).toHaveURL(/\/$/, { timeout: 20_000 });
    await section(page, "audit", "稽核紀錄");
    await expect(page.locator('[data-audit="room.close"]').filter({ hasText: code }).first()).toBeVisible();
  });

  test("the console on a phone @phone", async ({ browser }) => {
    const page = await adminPage(browser, true);
    for (const [key, h] of [
      ["overview", "總覽"],
      ["users", "使用者"],
      ["community", "讀書房與社群"],
      ["storage", "內容與儲存"],
      ["companion", "讀書夥伴"],
      ["settings", "網站設定"],
      ["system", "系統"],
      ["audit", "稽核紀錄"],
    ] as const) {
      await section(page, key, h);
      if (OUT) await page.screenshot({ path: `${OUT}/phone-${key}.png`, fullPage: true });
    }
    // the user drawer on a phone: full width minus the margins, fully on screen
    await section(page, "users", "使用者");
    await page.locator("main tbody tr").first().click();
    await drawerSettled(page);
    if (OUT) await page.screenshot({ path: `${OUT}/phone-user-drawer.png` });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "打開選單" }).click();
    await expect(
      page
        .getByRole("link", { name: "使用者" })
        .or(page.getByRole("button", { name: "使用者" }))
        .first(),
    ).toBeVisible();
    await settled(page); // the drawer slides in
    if (OUT) await page.screenshot({ path: `${OUT}/phone-menu.png` });
  });
});
