import { expect, test } from "./fixtures";
import { calendarDays, openRoom, pickDay, settled } from "./helpers";

test.describe("tool panels", () => {
  test("each key opens its panel, one at a time, with a title", { tag: "@smoke" }, async ({ page }) => {
    await openRoom(page);
    const titles: Record<string, string> = {
      t: "任務",
      s: "音景",
      m: "音樂",
      g: "場景",
      r: "一起讀",
    };
    for (const [key, title] of Object.entries(titles)) {
      await page.keyboard.press(key);
      const panel = page.locator(".nook-panel");
      await expect(panel).toHaveCount(1);
      await expect(panel.getByRole("heading", { name: title, exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(page.locator(".nook-panel")).toHaveCount(0);
    // the companion is one of the tool panels: bottom-left above the dock, wider, never over the toolbars
    await page.keyboard.press("a");
    const sheet = page.locator("#nook-companion");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "讀書夥伴" })).toBeVisible();
    await expect(page.locator(".nook-panel")).toHaveCount(0);
    await settled(page);
    const box = (await sheet.boundingBox())!;
    const dock = (await page.getByRole("toolbar", { name: "工具" }).boundingBox())!;
    expect(box.x).toBeLessThan(60);
    expect(box.y + box.height).toBeLessThanOrEqual(dock.y);
    expect(box.y).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("the card's bottom edge stays put when switching; the clock stays beside widgets, steps aside without them", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("t");
    await settled(page);
    const b1 = await page.locator(".nook-panel").evaluate((e) => e.getBoundingClientRect().bottom);
    await page.keyboard.press("g");
    await settled(page);
    const b2 = await page.locator(".nook-panel").evaluate((e) => e.getBoundingClientRect().bottom);
    // the same edge, give or take the sub-pixel a different card height lands on
    expect(Math.abs(b2 - b1)).toBeLessThan(1);
    // 時鐘 has widgets: the clock clears the panel with a smaller step (and shrinks), so it doesn't land on them
    const shift = () => page.locator(".nook-stage").evaluate((e) => parseFloat(getComputedStyle(e).translate) || 0);
    const withWidgets = await shift();
    expect(withWidgets).toBeGreaterThan(0);
    // 氛圍 has none: its corner time takes the full step aside
    await page.keyboard.press("3");
    await settled(page);
    expect(await shift()).toBeGreaterThan(withWidgets);
  });

  test("tasks: add, see the estimate, tick one off", { tag: "@smoke" }, async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("t");
    const input = page.getByPlaceholder(/新增任務/);
    for (const t of ["e2e 微積分", "e2e 英文"]) {
      await input.fill(t);
      await input.press("Enter");
    }
    const panel = page.locator(".nook-panel");
    await expect(panel.getByText("e2e 微積分")).toBeVisible();
    await expect(panel.getByText(/還有 \d+ 個番茄/)).toBeVisible();
    await panel.getByRole("checkbox").first().click();
    await expect(panel.getByText(/1 \/ \d+ 完成/)).toBeVisible();
  });

  test("tasks: plan ahead, move between days, carry yesterday's over, keep a 待辦 list", async ({ page }) => {
    await calendarDays(page); // "yesterday" is worked out below by the calendar
    await openRoom(page);
    await page.keyboard.press("t");
    const panel = page.locator(".nook-panel");
    const input = panel.getByRole("textbox", { name: "新增任務" });
    const tab = (name: RegExp) => panel.getByRole("button", { name }).or(panel.getByRole("radio", { name })).first();

    // 之後: lands on tomorrow by default, grouped under 明天
    await tab(/^之後/).click();
    await input.fill("e2e 複習期中");
    await input.press("Enter");
    await expect(panel.locator("li", { hasText: /^明天$/ })).toBeVisible();
    await expect(panel.getByText("e2e 複習期中")).toBeVisible();
    await expect(tab(/之後 · 1/)).toBeVisible();

    // 今天: add one, then move it to yesterday with its date menu → shows as left over
    await tab(/^今天/).click();
    await input.fill("e2e 寫作業");
    await input.press("Enter");
    const row = panel.locator("li", { hasText: "e2e 寫作業" });
    await row.hover();
    await row.getByRole("button", { name: /日期：今天/ }).click();
    const y = await page.evaluate(() => {
      const d = new Date(Date.now() - 86_400_000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    await pickDay(page, page.getByRole("button", { name: "選日期" }), y);
    await expect(panel.getByText("之前沒做完的")).toBeVisible();
    await expect(row.getByText("昨天的")).toBeVisible();
    await panel.getByRole("button", { name: "全部移到今天" }).click();
    await expect(panel.getByText("之前沒做完的")).toHaveCount(0);

    // to 待辦 and back
    await row.hover();
    await row.getByRole("button", { name: /日期：今天/ }).click();
    await page.getByRole("button", { name: "不排日期（移到待辦）" }).click();
    await tab(/^待辦/).click();
    await expect(panel.getByText("e2e 寫作業")).toBeVisible();
    const b = panel.locator("li", { hasText: "e2e 寫作業" });
    await b.hover();
    await b.getByRole("button", { name: "排日期" }).click();
    await page.getByRole("button", { name: /^今天/ }).last().click();
    await tab(/^今天/).click();
    await expect(panel.getByText("e2e 寫作業")).toBeVisible();
  });

  test("settings opens from the centre, not a corner", async ({ page }) => {
    await openRoom(page);
    const frames: number[][] = [];
    await page.keyboard.press(",");
    for (let i = 0; i < 8; i++) {
      const r = await page.locator("[role=dialog]").evaluate((e) => {
        const b = e.getBoundingClientRect();
        return [b.left + b.width / 2, b.top + b.height / 2];
      });
      frames.push(r);
      await settled(page);
    }
    // the dialog's centre stays near the viewport centre for the whole entrance
    for (const [x, y] of frames) {
      expect(Math.abs(x - 720)).toBeLessThan(40);
      expect(Math.abs(y - 450)).toBeLessThan(60);
    }
  });
});

test("with reduced motion a closed panel leaves the page (no closing animation to wait for)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openRoom(page);
  await page.keyboard.press("t");
  await expect(page.locator(".nook-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".nook-panel")).toHaveCount(0);
});

test("today as a timeline: a task given a time is a block as long as its estimate, beside what was studied", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 16, 10, 0) });
  await calendarDays(page);
  await openRoom(page);
  // a focus studied this morning, 09:00–09:25
  await page.evaluate(async () => {
    const db = (window as unknown as { __nook: { db: { createSession: (s: object) => Promise<unknown> } } }).__nook.db;
    const at = (h: number, m: number) => new Date(2026, 11, 16, h, m).getTime();
    await db.createSession({ phase: "focus", startedAt: at(9, 0), endedAt: at(9, 25), durationMs: 25 * 60_000, pomodoro: true, taskId: null, subjectId: null, roomId: null, note: "" });
  });
  await page.keyboard.press("t");
  const panel = page.locator(".nook-panel");
  await panel.getByLabel("新增任務").fill("e2e 微積分");
  await panel.getByLabel("新增任務").press("Enter");
  await panel.getByRole("button", { name: "時間表", exact: true }).click();
  await expect(panel.getByText("計畫 0 分 · 實際讀了 25 分")).toBeVisible();
  await expect(panel.getByRole("img", { name: "讀了：沒指定科目 09:00–09:25" })).toBeVisible();
  // give it a time: a block of one pomodoro (25 min)
  await panel.getByLabel("「e2e 微積分」幾點開始").fill("11:00");
  const block = panel.getByRole("button", { name: "計畫：e2e 微積分 11:00–11:25" });
  await expect(block).toBeVisible();
  await expect(panel.getByText("計畫 25 分 · 實際讀了 25 分")).toBeVisible();
  // move it, then take it off
  await block.click();
  await panel.getByLabel("「e2e 微積分」幾點開始").fill("14:00");
  await panel.getByRole("button", { name: "改時間" }).click();
  await expect(panel.getByRole("button", { name: "計畫：e2e 微積分 14:00–14:25" })).toBeVisible();
  await panel.getByRole("button", { name: "計畫：e2e 微積分 14:00–14:25" }).click();
  await panel.getByRole("button", { name: "拿掉時間" }).click();
  await expect(panel.getByText("還沒排時間的")).toBeVisible();
});
