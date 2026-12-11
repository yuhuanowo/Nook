import { expect, test, type Page } from "@playwright/test";
import { openRoom } from "./helpers";

type Store = {
  boards: Record<string, { ids: string[] }>;
  add: (p: string, i: string, s?: string) => string;
  remove: (p: string, k: string) => void;
  setOpt: (k: string, o: string, v: string) => void;
};
const put = (page: Page, items: [string, string][]) =>
  page.evaluate((items) => {
    const w = (window as unknown as { __nook: { widgets: { getState: () => Store } } }).__nook.widgets.getState();
    for (const k of [...w.boards.desk.ids]) w.remove("desk", k);
    return items.map(([id, size]) => w.add("desk", id, size));
  }, items);

const ALL = ["clock", "focus", "countdown", "alarm", "calendar", "worldclock", "today", "week", "streak", "task", "exam", "notes", "weather", "music", "sounds", "together", "quote", "breathe"];
const SIZES_OF: Record<string, string[]> = { countdown: ["s", "m"], alarm: ["s", "m"], worldclock: ["s", "m"], week: ["s", "m"], exam: ["s", "m"], together: ["s", "m"], quote: ["s", "m"] };

test.describe("every widget", () => {
  test("renders at every size it comes in, with something in it, and no errors", async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource|favicon/.test(m.text()) && errors.push(m.text()));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await openRoom(page);
    await page.keyboard.press("4");
    for (const size of ["s", "m", "l"]) {
      const items = ALL.filter((id) => (SIZES_OF[id] ?? ["s", "m", "l"]).includes(size)).map((id) => [id, size] as [string, string]);
      await put(page, items);
      await page.waitForTimeout(900);
      for (const [id] of items) {
        const card = page.locator(`[data-widget=${id}]`).first();
        await expect(card, `${id} (${size})`).toHaveAttribute("data-size", size);
        expect((await card.innerText()).trim().length, `${id} (${size}) is empty`).toBeGreaterThan(0);
      }
    }
    expect(errors).toEqual([]);
  });

  test("外觀: a widget's look changes its card; 自動 draws its own picture (weather sky, paper)", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("4");
    const [weather] = await put(page, [
      ["weather", "s"],
      ["notes", "m"],
    ]);
    const card = page.locator(`[data-key="${weather}"]`);
    await expect(card).toHaveAttribute("data-look", "auto");
    await expect(card.locator(".nook-widget-backdrop")).toHaveCount(1);
    const b = (await card.boundingBox())!;
    await page.mouse.click(b.x + 40, b.y + 40, { button: "right" });
    await page.getByRole("menuitem", { name: "外觀" }).hover();
    await page.getByRole("menuitemradio", { name: "透明" }).click();
    await expect(card).toHaveAttribute("data-look", "clear");
    await expect(card.locator(".nook-widget-backdrop")).toHaveCount(0);
    await expect(page.locator("[data-widget=notes] .nook-widget-backdrop")).toHaveCount(1);
  });

  test("write straight into a widget: a sticky note, a task for today", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("4");
    await put(page, [
      ["notes", "m"],
      ["task", "l"],
    ]);
    await page.getByRole("textbox", { name: "新增便利貼" }).fill("手機放客廳");
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-widget=notes]")).toContainText("手機放客廳");
    await page.getByRole("textbox", { name: "新增今天的任務" }).fill("背 30 個單字");
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-widget=task]")).toContainText("背 30 個單字");
  });

  test("focus timer and breathing start from the widget", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("4");
    await put(page, [
      ["focus", "m"],
      ["breathe", "s"],
    ]);
    const focus = page.locator("[data-widget=focus]");
    await focus.getByRole("button", { name: "開始專注" }).click();
    await expect(focus.getByRole("button", { name: "暫停" })).toBeVisible();
    const breathe = page.locator("[data-widget=breathe]");
    await breathe.getByRole("button", { name: "開始" }).click();
    await expect(breathe.getByRole("timer")).toHaveAttribute("aria-label", /吸氣|停住|吐氣/);
  });
});
