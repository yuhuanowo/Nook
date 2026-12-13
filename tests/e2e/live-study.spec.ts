import { expect, test } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

/*
 * Against the real gateway (NOOK_LIVE=1; NOOK_LIVE_MODEL picks the model, default Gemini 3.5 Flash):
 * a real model sends long work to the background and it lands. Skipped otherwise.
 * Screenshots with NOOK_SHOTS.
 */
const LIVE = process.env.NOOK_LIVE === "1";
const SHOT = process.env.NOOK_SHOTS;
const MODEL = process.env.NOOK_LIVE_MODEL || "gemini-3.5-flash";

test.skip(!LIVE, "needs NOOK_LIVE=1 and a gateway key");

test("live: a background review pack lands, announced as a bubble or a toast", async ({ page }) => {
  test.setTimeout(900_000);
  await openRoom(page);
  await signUp(page, "背景實測");
  await page.reload();
  await openRoom(page);
  await page.getByRole("button", { name: "資料夾（L）" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page
    .locator("#nook-panel")
    .getByText(/拖進講義/)
    .click();
  await (await chooser).setFiles(["tests/fixtures/study/text-notes.pdf", "tests/fixtures/study/slides.pptx", "tests/fixtures/study/notes.docx"]);
  await expect(page.locator("#nook-panel li").filter({ hasText: "notes.docx" }).first()).toContainText("Word · 1 頁", { timeout: 120_000 });
  await page.keyboard.press("Escape");
  await page.evaluate((m) => (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: m }), MODEL);
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("把資料夾裡的三份講義整理成一份期中複習包，放到背景做就好");
  await box.press("Enter");
  const card = sheet.locator("[data-job]").first();
  await expect(card).toBeVisible({ timeout: 300_000 });
  if (SHOT) await sheet.screenshot({ path: `${SHOT}/live-job-started.png` });
  // a real model can finish before or after the student leaves the panel: the job card says when it's
  // done either way, and the announcement is the bubble (panel closed) or a toast (panel open)
  await expect(card).toHaveAttribute("data-status", /done|failed/, { timeout: 600_000 });
  await expect(
    page
      .locator("[data-nudge], [data-sonner-toast]")
      .filter({ hasText: /整理好了|沒做完/ })
      .first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(card).toHaveAttribute("data-status", "done");
  if (SHOT) {
    await card.scrollIntoViewIfNeeded();
    await sheet.screenshot({ path: `${SHOT}/live-job-done.png` });
  }
});

test("live: research with a cited, kept source", async ({ page }) => {
  test.setTimeout(600_000);
  await openRoom(page);
  await signUp(page, "查資料實測");
  await page.reload();
  await openRoom(page);
  await page.evaluate((m) => (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({ model: m, permission: "auto" }), MODEL);
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  const box = sheet.getByRole("textbox", { name: "跟夥伴說" });
  await box.fill("幫我上網查一下「連鎖律」是什麼，附出處，好的那頁存成資料來源");
  await box.press("Enter");
  // approvals (searching, reading, saving) — say yes to each as they come
  for (let i = 0; i < 6; i++) {
    const ok = sheet
      .getByRole("radio", { name: "這次可以" })
      .or(sheet.getByRole("button", { name: "這次可以" }))
      .first();
    const done = sheet.getByRole("button", { name: "停止" });
    await Promise.race([ok.waitFor({ timeout: 240_000 }).catch(() => null), done.waitFor({ state: "detached", timeout: 240_000 }).catch(() => null)]);
    if (!(await ok.isVisible().catch(() => false))) break;
    await ok.click();
    await sheet.getByRole("button", { name: "確定" }).click();
  }
  await expect(sheet.getByRole("button", { name: "停止" })).toHaveCount(0, { timeout: 300_000 });
  await page.waitForTimeout(1000);
  if (SHOT) await sheet.screenshot({ path: `${SHOT}/live-research.png` });
  const sources = await page.evaluate(async () => (await (await fetch("/api/study/sources")).json()).sources as { title: string; url: string }[]);
  expect(sources.length).toBeGreaterThan(0);
});
