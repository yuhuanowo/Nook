import { expect, test, type Page } from "./fixtures";
import { calendarDays, openRoom, pickDay, still } from "./helpers";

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

const ALL = [
  "clock",
  "focus",
  "countdown",
  "alarm",
  "calendar",
  "worldclock",
  "today",
  "week",
  "streak",
  "task",
  "exam",
  "notes",
  "weather",
  "music",
  "sounds",
  "together",
  "quote",
  "breathe",
  "todo",
  "subjects",
  "habits",
  "cards",
  "done",
  "daycount",
  "sunmoon",
  "scene",
  "friends",
];
const SIZES_OF: Record<string, string[]> = {
  countdown: ["s", "m"],
  alarm: ["s", "m"],
  worldclock: ["s", "m"],
  week: ["s", "m"],
  exam: ["s", "m"],
  together: ["s", "m"],
  quote: ["s", "m"],
  daycount: ["s", "m"],
};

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
      await still(page);
      for (const [id] of items) {
        const card = page.locator(`[data-widget=${id}]`).first();
        await expect(card, `${id} (${size})`).toHaveAttribute("data-size", size);
        expect((await card.innerText()).trim().length, `${id} (${size}) is empty`).toBeGreaterThan(0);
      }
    }
    expect(errors).toEqual([]);
  });

  test("外觀: a widget's look changes its card (YunUI surfaces, no pictures of its own)", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("4");
    const [weather] = await put(page, [["weather", "s"]]);
    const card = page.locator(`[data-key="${weather}"]`);
    await expect(card).toHaveAttribute("data-look", "auto");
    const b = (await card.boundingBox())!;
    await page.mouse.click(b.x + 40, b.y + 40, { button: "right" });
    await page.getByRole("menuitem", { name: "外觀" }).hover();
    await page.getByRole("menuitemradio", { name: "透明" }).click();
    await expect(card).toHaveAttribute("data-look", "clear");
  });

  test("weather: the temperature shows from the forecast before the live reading arrives, never a dash beside real data", async ({ page }) => {
    // the live reading is slow (it often is, the first time); the forecast answers
    await page.route("**/api/weather?**", async (route) => {
      await new Promise((r) => setTimeout(r, 15_000));
      await route.continue().catch(() => {});
    });
    await page.route("**/api/weather/forecast?**", (route) => {
      const now = Date.now();
      const hour = Math.floor(now / 3_600_000) * 3_600_000;
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return route.fulfill({
        json: { hourly: Array.from({ length: 24 }, (_, i) => ({ t: hour + i * 3_600_000, temp: 21 + i * 0.1, code: 0, pop: 0, isDay: true })), daily: [{ day, max: 26, min: 18, code: 0, pop: 0 }] },
      });
    });
    await openRoom(page);
    await page.keyboard.press("4");
    const [weather] = await put(page, [["weather", "s"]]);
    const card = page.locator(`[data-key="${weather}"]`);
    await expect(card).toContainText("高 26° 低 18°");
    await expect(card).toContainText("21°");
    await expect(card).not.toContainText("—");
  });

  test("calendar: pick a day to see it, move months, today and what's next", async ({ page }) => {
    await openRoom(page);
    await page.evaluate(async () => {
      const d = await (window as unknown as { __nook: { db: { getDb: () => Promise<{ exams: { bulkPut: (r: unknown[]) => Promise<void> } }> } } }).__nook.db.getDb();
      const t = new Date();
      t.setDate(t.getDate() + 40);
      t.setHours(9, 0, 0, 0);
      await d.exams.bulkPut([{ id: "x1", name: "遠一點的考試", at: t.getTime(), subjectId: null, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null }]);
    });
    await page.keyboard.press("4");
    await put(page, [["calendar", "l"]]);
    const cal = page.locator("[data-widget=calendar]");
    // 40 days out is in another month: today's list says what's next anyway
    await expect(cal).toContainText("接下來");
    await expect(cal).toContainText("遠一點的考試");
    // move to that month and pick the day
    const target = new Date();
    target.setDate(target.getDate() + 40);
    const months = (target.getFullYear() - new Date().getFullYear()) * 12 + target.getMonth() - new Date().getMonth();
    for (let i = 0; i < months; i++) await cal.getByRole("button", { name: "下個月" }).click();
    await cal.getByRole("button", { name: new RegExp(`^${target.getMonth() + 1} 月 ${target.getDate()} 日，有 1 件事`) }).click();
    await expect(cal).toContainText("09:00");
    await expect(cal.getByRole("button", { name: "今天", exact: true })).toBeVisible();
    await cal.getByRole("button", { name: "今天", exact: true }).click();
    await expect(cal).toContainText("今天");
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

  test("now playing: start music from the widget, then skip, seek and change the style", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("4");
    await put(page, [["music", "l"]]);
    const w = page.locator("[data-widget=music]");
    await w.getByRole("button", { name: "即時生成" }).click();
    await expect(w.getByRole("button", { name: "暫停" })).toBeVisible();
    await expect(w).toContainText("即時生成");
    const title = w.locator("p.font-semibold").first();
    const first = await title.innerText();
    await w.getByRole("button", { name: "下一首" }).click();
    await expect(title).not.toHaveText(first);
    await w.getByRole("group", { name: "音樂風格" }).getByRole("button", { name: "爵士" }).click();
    await expect(w).toContainText("即時生成 · 爵士");
    await expect(w.getByRole("slider", { name: "音樂音量" })).toBeVisible();
    await w.getByRole("button", { name: "暫停" }).click();
    await expect(w.getByRole("button", { name: "播放", exact: true })).toBeVisible();
  });

  test("to-do, habits, flash cards and a day to count to keep what you put in", async ({ page }) => {
    // "yesterday" below is worked out by the calendar: between midnight and 4 a.m. the room's study day hasn't turned
    await calendarDays(page);
    await openRoom(page);
    await page.keyboard.press("4");
    await put(page, [
      ["todo", "m"],
      ["habits", "m"],
      ["cards", "m"],
      ["daycount", "s"],
    ]);
    const todo = page.locator("[data-widget=todo]");
    await todo.getByLabel("新增待辦").fill("寫物理結報");
    await todo.getByRole("button", { name: "加入" }).click();
    await todo.getByRole("checkbox", { name: "做完了「寫物理結報」" }).click();
    await expect(todo).toContainText("都做完了");

    const habits = page.locator("[data-widget=habits]");
    await habits.getByLabel("新增習慣").fill("背單字");
    await habits.getByRole("button", { name: "加入" }).click();
    await habits.getByRole("checkbox", { name: "今天「背單字」" }).click();
    await expect(habits).toContainText("今天 1/1");
    await expect(habits).toContainText("1天");
    // large: yesterday can be ticked after the fact
    await page.evaluate(() => {
      const w = (
        window as unknown as { __nook: { widgets: { getState: () => { boards: { desk: { ids: string[] } }; setSize: (p: string, k: string, s: string) => void } } } }
      ).__nook.widgets.getState();
      const k = w.boards.desk.ids.find((x) => x.startsWith("habits"))!;
      w.setSize("desk", k, "l");
    });
    const y = "日一二三四五六"[new Date(Date.now() - 86_400_000).getDay()];
    await habits.getByRole("button", { name: `週${y}「背單字」沒做` }).click();
    await expect(habits).toContainText("2天");

    const cards = page.locator("[data-widget=cards]");
    await cards.getByLabel("卡片正面").fill("ephemeral");
    await cards.getByLabel("卡片背面").fill("短暫的");
    await cards.getByRole("button", { name: "加一張" }).click();
    await cards.getByRole("button", { name: "完成", exact: true }).click();
    await cards.getByRole("button", { name: /正面：ephemeral/ }).click();
    await expect(cards).toContainText("短暫的");

    const day = page.locator("[data-widget=daycount]");
    await day.getByLabel("倒數什麼").fill("寒假");
    const d = new Date(Date.now() + 10 * 86_400_000).toLocaleDateString("sv-SE");
    await pickDay(page, day.getByRole("button", { name: "哪一天" }), d);
    await day.getByRole("button", { name: "好了" }).click();
    await expect(day).toContainText("寒假");
    await expect(day).toContainText("10");

    // all of it survives a reload
    await page.reload();
    await page.keyboard.press("4");
    await expect(page.locator("[data-widget=habits]")).toContainText("背單字");
    await expect(page.locator("[data-widget=daycount]")).toContainText("寒假");
  });

  test("the floating player comes in other shapes (設定 → 外觀)", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("4");
    await put(page, [["music", "s"]]);
    await page.locator("[data-widget=music]").getByRole("button", { name: "即時生成" }).click();
    const float = page.locator(".nook-float");
    await expect(float.getByRole("button", { name: "暫停" })).toBeVisible();
    for (const shape of ["卡片", "長條", "唱片"]) {
      await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { setSettings: (o: boolean, t: string) => void } } } }).__nook.ui.getState().setSettings(true, "look"));
      await page.getByRole("dialog").getByText(shape, { exact: true }).click();
      await page.keyboard.press("Escape");
      if (shape === "唱片") await expect(float.getByRole("button", { name: /^暫停：/ })).toBeVisible();
      else await expect(float.getByRole("button", { name: "暫停", exact: true })).toBeVisible();
    }
    await float.getByRole("button", { name: /^暫停：/ }).click();
    await expect(float.getByRole("button", { name: /^播放：/ })).toBeVisible();
  });

  test("basics: custom countdown and +1, edit a note, pick today's task, set a sound's volume", async ({ page }) => {
    await calendarDays(page); // the task below is dated by the calendar
    await openRoom(page);
    await page.evaluate(async () => {
      const d = await (window as unknown as { __nook: { db: { getDb: () => Promise<{ tasks: { bulkPut: (r: unknown[]) => Promise<void> } }> } } }).__nook.db.getDb();
      const now = Date.now();
      const day = new Date().toLocaleDateString("sv-SE");
      await d.tasks.bulkPut([
        { id: "tk1", title: "第三章習題", subjectId: null, estimate: 2, done: 0, completedAt: null, day, order: 1, notes: "", userId: null, createdAt: now, updatedAt: now, deletedAt: null },
      ]);
    });
    await page.keyboard.press("4");
    await put(page, [
      ["countdown", "m"],
      ["notes", "m"],
      ["task", "m"],
      ["sounds", "l"],
    ]);

    const cd = page.locator("[data-widget=countdown]");
    await cd.getByLabel("自訂倒數分鐘").fill("7");
    await cd.getByRole("button", { name: "開始" }).click();
    await expect(cd).toContainText("7 分鐘的倒數");
    await expect(cd).toContainText("響");
    await cd.getByRole("button", { name: "多 1 分鐘" }).click();
    await expect(cd).toContainText("8 分鐘的倒數");

    const notes = page.locator("[data-widget=notes]");
    await notes.getByLabel("新增便利貼").fill("先寫完習題");
    await notes.getByRole("button", { name: "貼上" }).click();
    await notes.getByRole("button", { name: "先寫完習題", exact: true }).click();
    await notes.getByLabel("修改便利貼").fill("先寫完第三章");
    await notes.getByLabel("修改便利貼").press("Enter");
    await expect(notes).toContainText("先寫完第三章");

    const task = page.locator("[data-widget=task]");
    await task.getByRole("button", { name: "第三章習題", exact: true }).click();
    await expect(task.getByRole("button", { name: "做完了" })).toBeVisible();

    const sounds = page.locator("[data-widget=sounds]");
    await sounds.getByRole("button", { pressed: false }).first().click();
    await expect(sounds.getByRole("slider").first()).toBeVisible();
  });

  test("weather: a denied location says so on the widget and offers the city search; 推測 opens the settings", async ({ page }) => {
    await page.addInitScript(() => {
      const q = navigator.permissions.query.bind(navigator.permissions);
      (navigator.permissions as unknown as { query: (d: { name: string }) => Promise<unknown> }).query = (d) =>
        d.name === "geolocation" ? Promise.resolve(Object.assign(new EventTarget(), { state: "denied", name: "geolocation", onchange: null })) : q(d as PermissionDescriptor);
    });
    await openRoom(page);
    await page.keyboard.press("4");
    await put(page, [
      ["weather", "m"],
      ["weather", "s"],
    ]);
    const m = page.locator("[data-widget=weather][data-size=m]");
    await expect(m).toContainText("沒允許定位");
    await expect(m.getByRole("button", { name: "選城市" })).toBeVisible();
    await page.locator("[data-widget=weather][data-size=s]").getByRole("button", { name: "推測" }).click();
    await expect(page.getByRole("dialog")).toContainText("位置");
  });

  test("the player's shape changes right on it (right-click) and in the music panel", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("m");
    await page.locator(".nook-panel").getByRole("group", { name: "播放器樣式" }).getByRole("button", { name: "長條" }).click();
    await page.locator(".nook-panel").getByRole("button", { name: "播放" }).first().click();
    await page.keyboard.press("Escape");
    await still(page);
    const float = page.locator(".nook-float").first();
    await expect(float.getByRole("button", { name: "暫停", exact: true })).toBeVisible();
    const f = (await float.boundingBox())!;
    await page.mouse.click(f.x + 120, f.y + f.height / 2, { button: "right" });
    await page.getByRole("menuitemradio", { name: "唱片" }).click();
    await expect(float.getByRole("button", { name: /^暫停：/ })).toBeVisible();
  });

  test("widgets that don't fit beside the clock are said, not silently hidden", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 760 });
    await openRoom(page);
    await page.evaluate(() => {
      const w = (window as unknown as { __nook: { widgets: { getState: () => Store } } }).__nook.widgets.getState();
      for (const k of [...w.boards.home.ids]) w.remove("home", k);
      for (const [id, size] of [
        ["calendar", "s"],
        ["quote", "m"],
        ["today", "m"],
        ["music", "m"],
        ["calendar", "m"],
        ["weather", "s"],
        ["week", "m"],
      ])
        w.add("home", id, size);
    });
    await page.keyboard.press("1");
    const note = page.getByRole("toolbar", { name: "放不下的小工具" });
    await expect(note).toContainText("這頁放不下");
    await note.getByRole("button", { name: "移到主畫面" }).click();
    await expect(note).toHaveCount(0);
  });

  test("StandBy keeps every widget, empty ones too (現在讀的 with no task, 考試倒數 with no exam)", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("4");
    await put(page, [
      ["task", "m"],
      ["exam", "s"],
      ["todo", "m"],
    ]);
    await page.evaluate(() => (document.documentElement.dataset.idle = "true"));
    await still(page);
    for (const id of ["task", "exam", "todo"]) {
      const card = page.locator(`[data-widget=${id}]`);
      await expect(card).toBeVisible();
      expect(Number(await card.evaluate((e) => getComputedStyle(e).opacity))).toBeGreaterThan(0.5);
    }
    if (process.env.NOOK_SHOTS) await page.screenshot({ path: `${process.env.NOOK_SHOTS}/idle-empty.png` });
  });
});

test("opening a panel hides only the widgets it actually covers", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRoom(page);
  await page.keyboard.press("4");
  await put(page, [
    ["quote", "m"],
    ["today", "m"],
    ["notes", "m"],
    ["week", "m"],
    ["weather", "m"],
    ["music", "m"],
  ]);
  await still(page);
  await page.getByRole("button", { name: "音樂" }).first().click();
  await expect(page.locator("#nook-panel")).toBeVisible();
  await still(page);
  const res = await page.evaluate(() => {
    const p = document.querySelector("#nook-panel")!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(".nook-widget")].map((w) => {
      const r = w.getBoundingClientRect();
      const over = r.left < p.right + 8 && r.right > p.left - 8 && r.top < p.bottom + 8 && r.bottom > p.top - 8;
      return { over, hidden: Number(getComputedStyle(w).opacity) < 0.1 };
    });
  });
  await page.screenshot({ path: test.info().outputPath("panel-covers.png") });
  expect(res.some((x) => !x.over)).toBe(true);
  for (const x of res) expect(x.hidden).toBe(x.over);
});
