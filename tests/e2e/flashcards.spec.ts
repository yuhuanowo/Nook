import { expect, test, type Page } from "@playwright/test";
import { openRoom } from "./helpers";

type Store = { boards: Record<string, { ids: string[] }>; add: (p: string, i: string, s?: string) => string; remove: (p: string, k: string) => void };

/** one medium flashcard widget on 主畫面 */
async function cards(page: Page) {
  await openRoom(page);
  await page.keyboard.press("4");
  await page.evaluate(() => {
    const w = (window as unknown as { __nook: { widgets: { getState: () => Store } } }).__nook.widgets.getState();
    for (const k of [...w.boards.desk.ids]) w.remove("desk", k);
    w.add("desk", "cards", "m");
  });
  return page.locator("[data-widget=cards]");
}

const LONG = "Lasting for a short period of time; existing only briefly, as an insect that lives for a single day, or a flower that opens at dawn and is gone by the evening of that same day.";

test("looking a word up fills in the back of a flashcard, and a long one still fits the card", async ({ page }) => {
  await page.route("**/api/dictionary?*", (r) => r.fulfill({ json: { term: "ephemeral", reading: "/ɪˈfɛmərəl/", meanings: [{ pos: "adjective", def: LONG }] } }));
  const w = await cards(page);
  await w.getByLabel("正面").fill("ephemeral");
  await w.getByRole("button", { name: "查字典" }).click();
  await expect(w.getByLabel("背面")).toHaveValue(/^\/ɪˈfɛmərəl\/ adjective\. Lasting/);
  if (process.env.NOOK_SHOTS) await w.screenshot({ path: `${process.env.NOOK_SHOTS}/cards-form.png` });
  await w.getByRole("button", { name: "加一張", exact: true }).click();
  await w.getByRole("button", { name: "完成" }).click();
  await w
    .getByRole("button", { name: /ephemeral/ })
    .first()
    .click();
  const face = w.getByRole("button", { name: /Lasting/ }).first();
  await expect(face).toBeVisible();
  if (process.env.NOOK_SHOTS) await w.screenshot({ path: `${process.env.NOOK_SHOTS}/cards-back.png` });
  expect(await face.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
});

test("a word that isn't there and a dictionary that's down are told apart; a late answer is dropped", async ({ page }) => {
  let status = 404;
  await page.route("**/api/dictionary?*", (r) => r.fulfill({ status, json: { error: "x" } }));
  const w = await cards(page);
  const look = w.getByRole("button", { name: "查字典" });
  await w.getByLabel("正面").fill("asdfgh");
  await look.click();
  await expect(w.getByRole("status")).toContainText("查不到「asdfgh」");
  status = 502;
  await look.click();
  await expect(w.getByRole("status")).toContainText("字典現在連不上");

  // the word changes while its lookup is still on the way
  await page.unroute("**/api/dictionary?*");
  let answer = () => {};
  const held = new Promise<void>((r) => (answer = r));
  await page.route("**/api/dictionary?*", async (r) => {
    await held;
    await r.fulfill({ json: { term: "old", reading: "", meanings: [{ pos: "adjective", def: "Not new." }] } });
  });
  await w.getByLabel("正面").fill("old");
  await look.click();
  await w.getByLabel("正面").fill("older");
  const done = page.waitForResponse("**/api/dictionary?*");
  answer();
  await done;
  await expect(w.getByLabel("背面")).toHaveValue("");
});
