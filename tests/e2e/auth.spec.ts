import { expect, test } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

test.describe("accounts", () => {
  test("sign up in the panel over the room, see the account, rename, delete it", { tag: "@smoke" }, async ({ page }) => {
    await openRoom(page);
    const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
    test.skip(!status.enabled || !status.email, "needs DATABASE_URL and email sign-in");

    await page.getByRole("button", { name: /登入，跨裝置同步/ }).click();
    const d = page.getByRole("dialog");
    await expect(d.getByRole("heading", { name: "登入窩 Nook" })).toBeVisible();
    // the room stays behind the panel
    await expect(page.locator(".nook-stage")).toBeAttached();
    await d.getByRole("button", { name: "註冊" }).click();
    await d.getByLabel("名字").fill("e2e 同學");
    await d.getByLabel("信箱").fill(`e2e-${Date.now()}@example.com`);
    await d.getByLabel("密碼").fill("password123");
    await d.getByRole("button", { name: "建立帳號" }).click();
    await expect(d).toHaveCount(0);
    await expect(page.getByRole("button", { name: /帳號：e2e 同學/ })).toBeVisible();

    await page.getByRole("button", { name: /帳號：e2e 同學/ }).click();
    const s = page.getByRole("dialog");
    await expect(s.getByText("已同步", { exact: false })).toBeVisible({ timeout: 10_000 });
    await expect(s.getByText("連結的服務")).toBeVisible();
    await s.getByRole("button", { name: "刪除帳號" }).click();
    await s.getByRole("button", { name: "確定刪除帳號" }).click();
    await expect(s.getByRole("button", { name: "登入或註冊" })).toBeVisible();
  });

  test("old /login links open the panel in the room", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("dialog").getByRole("heading", { name: "登入窩 Nook" })).toBeVisible();
  });

  test("wrong password says so in plain words", { tag: "@smoke" }, async ({ page }) => {
    await openRoom(page);
    const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
    test.skip(!status.enabled || !status.email, "needs DATABASE_URL and email sign-in");
    await page.getByRole("button", { name: /登入，跨裝置同步/ }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("信箱").fill("nobody-here@example.com");
    await d.getByLabel("密碼").fill("wrongpassword");
    await d.getByRole("button", { name: "登入", exact: true }).click();
    await expect(d.getByText("信箱或密碼不對。")).toBeVisible();
  });
  test("back from Google with an error: 設定 → 帳號 opens and says what happened (no bare error page)", async ({ page }) => {
    await openRoom(page);
    const email = await signUp(page, "行事曆同學");
    test.skip(!email, "needs DATABASE_URL and email sign-in");
    await page.goto("/?calendar=error&error=state_mismatch");
    await expect(page.getByRole("dialog").getByRole("heading", { name: "帳號", exact: true })).toBeVisible();
    await expect(page.getByText("授權過期或重複了，請再按一次「連結」。")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
});
