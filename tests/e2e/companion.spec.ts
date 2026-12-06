import { expect, test } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

// Talks to the real model: slow and costs a little, so it only runs when asked (E2E_AI=1).
test.describe("companion @ai", () => {
  test.skip(!process.env.E2E_AI, "set E2E_AI=1 to run the companion against the real model");

  test("asked to plan, it adds tasks; asked for rain, it changes the soundscape", async ({ page }) => {
    test.setTimeout(180_000);
    await openRoom(page);
    const email = await signUp(page, "e2e 夥伴");
    test.skip(!email, "needs DATABASE_URL and email sign-in");
    await page.reload();
    await openRoom(page);
    await page.keyboard.press("a");
    const panel = page.locator(".nook-panel");
    const box = panel.getByRole("textbox");
    await box.fill("幫我加兩個任務：微積分 5-2 習題、英文單字 Unit 7，各一個番茄。只要加，不用解釋。");
    await box.press("Enter");
    await expect(panel.getByText(/加了|新增|已/).first()).toBeVisible({ timeout: 90_000 });
    await expect.poll(async () => page.evaluate(async () => {
      const req = indexedDB.open("nook");
      const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
      return new Promise<string[]>((r) => {
        const q = db.transaction("tasks").objectStore("tasks").getAll();
        q.onsuccess = () => r((q.result as { title: string }[]).map((t) => t.title));
      });
    }), { timeout: 60_000 }).toEqual(expect.arrayContaining([expect.stringContaining("微積分"), expect.stringContaining("英文")]));

    await expect(panel.getByRole("button", { name: "停止" })).toHaveCount(0, { timeout: 60_000 });
    // start from café only, so a rain result can only come from the companion
    await page.getByRole("button", { name: /^音景/ }).click();
    const sounds = page.locator(".nook-panel");
    for (const name of ["雨聲", "營火"]) {
      const b = sounds.getByRole("button", { name, exact: true });
      if ((await b.getAttribute("aria-pressed")) === "true") await b.click();
    }
    await sounds.getByRole("button", { name: "咖啡廳", exact: true }).click();
    const mix = () => page.evaluate(() => JSON.parse(localStorage.getItem("nook-bridge") || "{}").state?.mix ?? {});
    expect((await mix()).rain ?? 0).toBe(0);
    await page.getByRole("button", { name: /^讀書夥伴/ }).click();
    await expect(panel.getByRole("button", { name: "停止" })).toHaveCount(0, { timeout: 60_000 });
    await box.fill("把音景換成只有雨聲，其他都關掉。");
    await box.press("Enter");
    await expect.poll(async () => { const m = await mix(); return (m.rain ?? 0) > 0 && (m.cafe ?? 0) === 0; }, { timeout: 90_000 }).toBe(true);
  });
});
