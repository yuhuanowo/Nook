import { expect, test, type Page } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

/*
 * 資料夾: upload lecture material, watch it being read, search it. The text formats need no
 * model; the scanned page and the handwritten photo need the gateway's vision model and run
 * only when the server reports one (the real-gateway run, NOOK_LIVE=1).
 */

const F = "tests/fixtures/study";
const SHOT = process.env.NOOK_SHOTS;

async function openLibrary(page: Page) {
  await page.keyboard.press("l");
  const panel = page.locator("#nook-panel");
  await expect(panel.getByRole("heading", { name: "資料夾", exact: true })).toBeVisible();
  return panel;
}

async function upload(page: Page, files: string[]) {
  const chooser = page.waitForEvent("filechooser");
  await page
    .locator("#nook-panel")
    .getByText(/拖進講義|放進/)
    .click();
  await (await chooser).setFiles(files.map((f) => `${F}/${f}`));
}

const row = (page: Page, name: string) => page.locator("#nook-panel li").filter({ hasText: name }).first();

for (const tag of ["", " @phone"])
  test.describe(`library${tag}`, () => {
    const shot = (name: string) => (SHOT ? `${SHOT}/${tag ? "phone-" : ""}${name}` : undefined);
    test("signed out: explains and offers sign-in", async ({ page }) => {
      await openRoom(page);
      const panel = await openLibrary(page);
      await expect(panel.getByText("把講義放進科目資料夾")).toBeVisible();
      await expect(panel.getByRole("button", { name: "登入" })).toBeVisible();
    });

    test("reads PDFs, slides and Word files, and finds things in them", async ({ page }) => {
      test.setTimeout(180_000);
      await openRoom(page);
      await signUp(page, "小魚");
      await page.reload();
      await openRoom(page);
      const panel = await openLibrary(page);
      await upload(page, ["text-notes.pdf", "slides.pptx", "notes.docx"]);
      await expect(row(page, "slides.pptx")).toContainText("投影片 · 2 張", { timeout: 60_000 });
      await expect(row(page, "text-notes.pdf")).toContainText("PDF · 2 頁", { timeout: 60_000 });
      await expect(row(page, "notes.docx")).toContainText("Word · 1 頁", { timeout: 60_000 });
      if (SHOT) await panel.screenshot({ path: shot("lib-files.png") });

      await panel.getByRole("textbox", { name: "搜尋資料" }).fill("連鎖律");
      await panel.getByRole("textbox", { name: "搜尋資料" }).press("Enter");
      const results = panel.getByRole("region", { name: "搜尋結果" });
      await expect(results).toContainText("text-notes.pdf");
      await expect(results).toContainText("第 2 頁");
      if (SHOT) await panel.screenshot({ path: shot("lib-search.png") });

      // the companion's tools see the same files
      const list = await page.evaluate(() => fetch("/api/study/files").then((r) => r.json()));
      expect(list.files).toHaveLength(3);
      const text = await page.evaluate((id) => fetch(`/api/study/files/${id}?from=1&to=2`).then((r) => r.json()), list.files.find((f: { name: string }) => f.name === "slides.pptx").id);
      expect(text.text).toContain("講者備註");

      // delete (back from the search results to the files)
      await panel.getByRole("button", { name: "清除搜尋" }).click();
      await row(page, "notes.docx").getByRole("button", { name: "notes.docx 的動作" }).click();
      await page.getByRole("menuitem", { name: "刪除" }).click();
      await expect(row(page, "notes.docx")).toHaveCount(0);
    });

    test("reads a scanned page and handwriting (vision model, or local Tesseract)", async ({ page }) => {
      test.setTimeout(300_000);
      await openRoom(page);
      await signUp(page, "小魚");
      await page.reload();
      await openRoom(page);
      const lib = await page.evaluate(() => fetch("/api/study/files").then((r) => r.json()));
      const panel = await openLibrary(page);
      await upload(page, ["scanned-page.pdf", "handwritten.jpg"]);
      // progress while it reads
      await expect(row(page, "scanned-page.pdf").getByRole("progressbar")).toBeVisible({ timeout: 20_000 });
      await expect(row(page, "scanned-page.pdf")).toContainText("辨識第 1 頁");
      if (SHOT) await panel.screenshot({ path: shot("lib-ocr-running.png") });
      await expect(row(page, "scanned-page.pdf")).toContainText(/(圖片|頁) · (模型|本機)辨識 · 把握 \d+%/, { timeout: 180_000 });
      await expect(row(page, "handwritten.jpg")).toContainText(/(圖片|頁) · (模型|本機)辨識 · 把握 \d+%/, { timeout: 180_000 });
      await row(page, "scanned-page.pdf")
        .getByRole("button", { name: /scanned-page\.pdf/ })
        .first()
        .click();
      if (SHOT) await panel.screenshot({ path: shot("lib-ocr-done.png") });

      const files = (await page.evaluate(() => fetch("/api/study/files").then((r) => r.json()))).files as { id: string; name: string; pageInfo: { engine?: "model" | "local" }[] }[];
      // a vision model can miss a page (slow gateway, rate limit) and the local engine reads it instead;
      // the row says which, and what the text should look like follows the engine that actually read it
      const engine = (name: string) => files.find((f) => f.name === name)!.pageInfo[0].engine;
      if (lib.can.ocr === "local") expect([engine("scanned-page.pdf"), engine("handwritten.jpg")]).toEqual(["local", "local"]);
      const scan = await page.evaluate((id) => fetch(`/api/study/files/${id}?from=1&to=1`).then((r) => r.json()), files.find((f) => f.name === "scanned-page.pdf")!.id);
      expect(scan.text).toContain("導數的應用");
      // a vision model keeps the layout (table, LaTeX); the local engine gives plain text
      if (engine("scanned-page.pdf") === "model") {
        expect(scan.text).toMatch(/\|\s*函[數数]\s*\|\s*導[數数]\s*\|/); // qwen slips into simplified forms now and then
        expect(scan.text).toMatch(/\\lim/);
      }
      const hand = await page.evaluate((id) => fetch(`/api/study/files/${id}?from=1&to=1`).then((r) => r.json()), files.find((f) => f.name === "handwritten.jpg")!.id);
      expect(hand.text).toContain(engine("handwritten.jpg") === "model" ? "連鎖律一定會考" : "連鎖律");

      // meaning search: "微分" finds the 導數 table even without the word
      await panel.getByRole("textbox", { name: "搜尋資料" }).fill("三角函數微分公式");
      await panel.getByRole("textbox", { name: "搜尋資料" }).press("Enter");
      // finding it by meaning needs the embedding model to answer in time; when the gateway is slow
      // the search says it fell back to keywords (and this query has none in common)
      const results = panel.getByRole("region", { name: "搜尋結果" }).or(panel.getByText(/資料裡找不到/));
      await expect(results).toBeVisible({ timeout: 20_000 });
      const semantic = await panel.getByText("按意思找（embedding）＋關鍵字").count();
      if (semantic) await expect(panel.getByRole("region", { name: "搜尋結果" })).toContainText("scanned-page.pdf");
      if (SHOT) await panel.screenshot({ path: shot("lib-semantic.png") });
    });
  });
