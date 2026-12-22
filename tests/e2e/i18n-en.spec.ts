import { expect, test, type Page, type TestInfo } from "./fixtures";
import type { Server } from "node:http";
import { openRoom, signUp, settled } from "./helpers";
import { lastToolResult, lastUserText, startScriptedModel } from "./scripted-model";

/**
 * The room in English: 設定 → 外觀 → 語言 switches it; the shell, settings and sign-in then show no
 * Chinese (apart from the language switch itself, which names each language in its own words);
 * the choice survives a reload and follows the account to a second device.
 */
const HAN = /[\p{Script=Han}]/u;
/** the visible text of a region, minus the language row (which keeps 語言 and 繁體中文 on purpose) */
const chrome = (page: Page, sel: string) =>
  page.evaluate((sel) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      out.push(el.innerText);
      for (const n of el.querySelectorAll<HTMLElement>("[aria-label],[title],[placeholder]"))
        out.push(n.getAttribute("aria-label") ?? "", n.getAttribute("title") ?? "", n.getAttribute("placeholder") ?? "");
    }
    return out.filter(Boolean).join("\n");
  }, sel);
/** the shell: both toolbars and the greeting/clock block (widgets, scene names and the other features have their own passes) */
const SHELL = '[role=toolbar][aria-label=Tools], [role=toolbar][aria-label="Pages and settings"], .nook-stage [role=timer]';

/** the language row is YunUI's LanguageSwitcher: a pill that opens a short list */
async function pickLanguage(page: Page, name: "English" | "繁體中文") {
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: /^(Language|語言)/ }).click();
  // the list floats in a portal on <body>, outside the dialog
  await page.getByRole("button", { name, exact: true }).click();
}

/** a settings section: its button, or, on a phone, the dropdown that lists them */
async function pickSection(page: Page, name: RegExp) {
  const d = page.getByRole("dialog");
  await d.first().waitFor(); // the settings code loads on first open
  const button = d.getByRole("button", { name }).first();
  if (await button.isVisible().catch(() => false)) return button.click();
  await d.getByRole("combobox").first().click();
  await page.getByRole("option", { name }).first().click();
}

/** back to Chinese (the account keeps the language, and the other suites read Chinese) */
async function toChinese(page: Page) {
  await page.goto("/");
  await openRoom(page);
  await page.getByRole("button", { name: /^(設定|Settings)/ }).click();
  await pickSection(page, /^(外觀|Appearance)/);
  await pickLanguage(page, "繁體中文");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hant-TW");
  // the account sync carries it: the server's copy of the account says zh-TW (asked, not sniffed off
  // the wire: a wait for one particular request had no end when the sync sent it in another shape)
  await expect
    .poll(() => page.evaluate(async () => (await (await fetch("/api/state")).json()).state?.room?.value?.lang), { timeout: 20_000, message: "the account's language on the server" })
    .toBe("zh-TW");
}

async function toEnglish(page: Page) {
  // the language follows the account: a signed-in account may already be in English from an earlier run
  await page.getByRole("button", { name: /^(設定|Settings)/ }).click();
  const d = page.getByRole("dialog");
  await pickSection(page, /^(外觀|Appearance)/);
  await pickLanguage(page, "English");
  await expect(d.getByRole("heading", { name: "Appearance" })).toBeVisible();
  return d;
}

test("switch to English: shell, settings and sign-in lose their Chinese; it survives a reload", async ({ page }) => {
  await openRoom(page);
  const d = await toEnglish(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect((await page.context().cookies()).find((c) => c.name === "nook-lang")?.value).toBe("en");

  // settings: the dialog itself (the language row keeps 語言 / 繁體中文 on purpose)
  await expect(d.getByRole("button", { name: /^Language.*: English$/ })).toBeVisible();
  const text = (await d.innerText()).replace(/語言|繁體中文/g, "");
  expect(text).not.toMatch(HAN);
  for (const name of [/^Clock/, /^Timer/, /^Account/, /^About/]) await expect(d.getByRole("button", { name }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);

  // the room's chrome: the dock and the toolbar
  await expect(page.getByRole("button", { name: /^Settings/ })).toBeVisible();
  expect(await chrome(page, SHELL)).not.toMatch(HAN);

  // sign-in panel
  await page
    .getByRole("button", { name: /Sign in/i })
    .first()
    .click();
  const login = page.getByRole("dialog");
  await expect(login.getByRole("heading", { name: "Sign in to Nook" })).toBeVisible();
  expect(await login.innerText()).not.toMatch(HAN);
  await page.keyboard.press("Escape");

  // reload: still English, and no flash of Chinese in the first paint of the room
  await page.reload();
  await expect(page.locator(".nook-stage [role=timer], .nook-stage svg[role=img]").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: /^Settings/ })).toBeVisible();
  expect(await chrome(page, SHELL)).not.toMatch(HAN);

  // and back to Chinese
  await page.getByRole("button", { name: /^Settings/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Appearance/ })
    .click();
  await pickLanguage(page, "繁體中文");
  await expect(page.getByRole("dialog").getByRole("heading", { name: "外觀" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hant-TW");
});

test("a browser that asks for English starts in English; Chinese browsers and old rooms stay Chinese", async ({ browser }) => {
  const en = await (await browser.newContext({ locale: "en-US" })).newPage();
  await openRoom(en);
  await expect(en.getByRole("button", { name: /^Settings/ })).toBeVisible();
  await en.context().close();

  const old = await (await browser.newContext({ locale: "en-US" })).newPage();
  // a room saved before the language existed (store version 6) keeps speaking Chinese
  await old.addInitScript(() => localStorage.setItem("nook-room", JSON.stringify({ state: { clockStyle: "classic" }, version: 6 })));
  await openRoom(old);
  await expect(old.getByRole("button", { name: /^設定/ })).toBeVisible();
  await old.context().close();
});

test("the language follows the account to a second device", async ({ browser }) => {
  test.setTimeout(120_000);
  const mk = async () => {
    const p = await (await browser.newContext({ locale: "zh-TW" })).newPage();
    await p.setViewportSize({ width: 1400, height: 900 });
    await openRoom(p);
    return p;
  };
  const a = await mk();
  const email = await signUp(a, "Language tester");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await openRoom(a);
  await toEnglish(a);
  await expect.poll(() => a.evaluate(async () => (await (await fetch("/api/state")).json()).state.room?.value?.lang), { timeout: 15_000 }).toBe("en");

  const b = await mk();
  const st = await b.evaluate(
    async (email) => (await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) })).status,
    email,
  );
  expect(st).toBe(200);
  await openRoom(b);
  await expect(b.getByRole("button", { name: /^Settings/ })).toBeVisible({ timeout: 15_000 });
  await expect(b.locator("html")).toHaveAttribute("lang", "en");
});

test("English: widgets, the exam pill, the tool panels and the widget gallery show no Chinese", async ({ page }) => {
  await openRoom(page);
  await toEnglish(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // the widgets on the page and the exam countdown in the toolbar
  expect(await chrome(page, ".nook-widgets")).not.toMatch(HAN);
  await expect(page.getByRole("button", { name: /^Exam countdown/ }).first()).toBeVisible();
  expect(await chrome(page, '[role=toolbar][aria-label="Exam countdown"], button[aria-label^="Exam countdown"]')).not.toMatch(HAN);

  // each tool panel, in English
  for (const key of ["t", "s", "m", "g", "r"]) {
    await page.keyboard.press(key);
    const panel = page.locator(".nook-panel");
    await expect(panel).toHaveCount(1);
    // (the default name a new room picks, 同學 + a number, is the visitor's own content: not translated)
    expect((await chrome(page, ".nook-panel")).replace(/同學\d+/g, ""), `panel ${key}`).not.toMatch(HAN);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
  }

  // the widget gallery (edit mode, from a widget's menu)
  await page.locator("[data-widget]").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Edit widgets/ }).click();
  const gallery = page.locator(".nook-gallery");
  await expect(gallery).toBeVisible();
  expect(await chrome(page, ".nook-gallery")).not.toMatch(HAN);
});

/*
 * The companion, the folder and the companion settings in English: an empty companion, a scripted turn with its steps,
 * each folder tab, and the companion's settings under Account. Only the chrome is checked (user content and model
 * output are not); screenshots for a visual pass go to NOOK_I18N_SHOTS when it is set.
 */
async function englishCompanionChrome(page: Page, testInfo: TestInfo) {
  test.setTimeout(180_000);
  const { startScriptedModel, lastToolResult } = await import("./scripted-model");
  const model = await startScriptedModel(3199, ({ messages }) => {
    if (lastToolResult(messages)) return [{ type: "text", text: "All set." }];
    return [{ type: "tool_use", name: "mcp__nook__get_today", input: {} }];
  });
  const shots = process.env.NOOK_I18N_SHOTS;
  const shot = async (name: string) => {
    if (shots) await page.screenshot({ path: `${shots}/${testInfo.project.name}-${name}.png` });
  };
  try {
    await openRoom(page);
    const email = await signUp(page, "Language tester");
    test.skip(!email, "needs DATABASE_URL and email sign-in");
    await page.reload();
    await openRoom(page);
    await toEnglish(page);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
    await page.evaluate(() =>
      (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({
        model: "nook-scripted",
        msgs: [],
        threadId: crypto.randomUUID(),
      }),
    );

    // empty state
    await page
      .getByRole("button", { name: /^Companion/ })
      .first()
      .click();
    const sheet = page.locator("#nook-companion");
    await expect(sheet.getByRole("textbox", { name: /Message the companion/ })).toBeVisible({ timeout: 20_000 });
    expect(await chrome(page, "#nook-companion")).not.toMatch(HAN);
    await shot("companion-empty");

    // a scripted turn with a step
    await sheet.getByRole("textbox", { name: /Message the companion/ }).fill("What's on today?");
    await sheet.getByRole("textbox", { name: /Message the companion/ }).press("Enter");
    await expect(sheet.getByText("All set.")).toBeVisible({ timeout: 30_000 });
    await expect(sheet.getByText("Checked today", { exact: false }).first()).toBeVisible();
    expect(await chrome(page, "#nook-companion")).not.toMatch(HAN);
    await shot("companion-turn");
    await page.keyboard.press("Escape");

    // folder tabs
    await page
      .getByRole("button", { name: /^Folder/ })
      .first()
      .click();
    const panel = page.locator("#nook-panel");
    await expect(panel.getByRole("heading", { name: "Folder", exact: true })).toBeVisible();
    expect(await chrome(page, "#nook-panel")).not.toMatch(HAN);
    for (const tab of ["Notes", "Quizzes", "Mistakes", "Sources"]) {
      await panel.getByText(tab, { exact: true }).first().click();
      await expect(panel.getByText(tab, { exact: true }).first()).toBeVisible();
      expect(await chrome(page, "#nook-panel")).not.toMatch(HAN);
      await shot(`folder-${tab.toLowerCase()}`);
    }
    await page.keyboard.press("Escape");

    // account → companion settings
    await page.getByRole("button", { name: /^Settings/ }).click();
    const d = page.getByRole("dialog");
    await pickSection(page, /^Account/);
    await expect(d.getByText("Companion", { exact: true }).first()).toBeVisible();
    const text = (await d.innerText()).replace(/語言|繁體中文/g, "");
    expect(text).not.toMatch(HAN);
    await d.getByText("Companion", { exact: true }).first().scrollIntoViewIfNeeded();
    await shot("account-companion");
    await d.getByText("Models the companion uses", { exact: true }).first().scrollIntoViewIfNeeded();
    await shot("account-models");
    await d.getByText("Usage", { exact: true }).first().scrollIntoViewIfNeeded();
    await shot("account-usage");
  } finally {
    await new Promise((r) => model.close(r));
  }
}

test("English companion, folder tabs and companion settings show no Chinese chrome", ({ page }, testInfo) => englishCompanionChrome(page, testInfo));
test("English companion, folder tabs and companion settings show no Chinese chrome @phone", ({ page }, testInfo) => englishCompanionChrome(page, testInfo));

/* ---- the study library in English: a scripted background job and an uploaded scan show no Chinese ---- */
test.describe("study library in English", () => {
  test.use({ locale: "en-US" });
  const PORT = 3199;
  const SHOTS = process.env.NOOK_SHOTS;
  let model: Server;
  const text = (m: { content: unknown }) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content));
  const isWorker = (messages: { role: string; content: unknown }[]) => messages.some((m) => text(m).includes("要整理的檔案"));

  test.beforeAll(async () => {
    model = await startScriptedModel(
      PORT,
      ({ messages }) => {
        if (isWorker(messages)) {
          const ids = [...text(messages[0]).matchAll(/id: ([0-9a-f-]{36})/g)].map((m) => m[1]);
          const reads = messages.filter((m) => m.role === "user" && text(m).includes("tool_result")).length;
          if (reads < ids.length) return [{ type: "tool_use", name: "mcp__nook__read_material", input: { id: ids[reads], from: 1, to: 5 } }];
          if (reads === ids.length)
            return [
              {
                type: "tool_use",
                name: "mcp__nook__save_pack",
                input: { title: "Midterm pack", markdown: "## Cells\n\n- The membrane controls what passes", sources: [{ name: "text-notes.pdf", page: 1 }] },
              },
            ];
          return [{ type: "text", text: "Saved." }];
        }
        if (lastToolResult(messages)) return [{ type: "text", text: "Started it in the background." }];
        if (lastUserText(messages).includes("review pack"))
          return [{ type: "tool_use", name: "mcp__nook__start_study_job", input: { kind: "pack", title: "Midterm pack", brief: "Make a midterm review pack." } }];
        return [{ type: "text", text: "Hello." }];
      },
      { delayMs: ({ messages }) => (isWorker(messages) ? 2500 : 0) },
    );
  });
  test.afterAll(async () => {
    await new Promise((r) => model?.close(r));
  });

  for (const tag of ["", " @phone"])
    test(`file status and job steps have no Chinese${tag}`, async ({ page }) => {
      test.setTimeout(240_000);
      const p = tag ? "phone-" : "";
      await openRoom(page);
      const email = await signUp(page, "Study Tester");
      test.skip(!email, "needs DATABASE_URL and email sign-in");
      await page.reload();
      await openRoom(page);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
      await page.evaluate(() =>
        (window as unknown as { __nook: { companion: { chat: { setState: (s: object) => void } } } }).__nook.companion.chat.setState({
          model: "nook-scripted",
          msgs: [],
          threadId: crypto.randomUUID(),
        }),
      );

      // a text PDF and a scan (OCR steps), while it reads
      await page.keyboard.press("l");
      const panel = page.locator("#nook-panel");
      await expect(panel.getByRole("heading", { name: "Folder", exact: true })).toBeVisible();
      const chooser = page.waitForEvent("filechooser");
      await panel.getByText(/Drop handouts/).click();
      await (await chooser).setFiles(["tests/fixtures/study/text-notes.pdf", "tests/fixtures/study/scanned-page.pdf"]);
      const scan = panel.locator("li").filter({ hasText: "scanned-page.pdf" }).first();
      await expect(scan).toBeVisible({ timeout: 30_000 });
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${p}folder-reading.png` });
      await expect(scan).not.toContainText("Getting ready", { timeout: 90_000 });
      await expect(scan.locator('[aria-label="Reading"]')).toHaveCount(0, { timeout: 120_000 });
      await expect(panel.locator("li").filter({ hasText: "text-notes.pdf" }).first()).toContainText("PDF", { timeout: 60_000 });
      // expand the step list if the file row offers it
      await scan.click().catch(() => {});
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${p}folder-files.png` });
      const list = await panel.locator("ul").first().innerText();
      expect(list).not.toMatch(HAN);
      // the API itself hands the page English text for the steps and the title
      const jobs = await page.evaluate(async () => (await (await fetch("/api/study/jobs")).json()).jobs as { title: string; error: string | null; steps: { label: string; detail?: string }[] }[]);
      expect(jobs.length).toBeGreaterThan(0);
      for (const j of jobs) expect(JSON.stringify([j.title, j.error, j.steps])).not.toMatch(HAN);
      const files = await page.evaluate(async () => (await (await fetch("/api/study/files")).json()).files as { error: string | null }[]);
      expect(JSON.stringify(files.map((f) => f.error))).not.toMatch(HAN);
      await page.keyboard.press("Escape");

      // a scripted background job
      await page.keyboard.press("a");
      const sheet = page.locator("#nook-companion");
      const box = sheet.getByRole("textbox", { name: /Message the companion/ });
      await box.fill("make a review pack from my folder");
      await box.press("Enter");
      const card = sheet.locator("[data-job]").first();
      await expect(card).toBeVisible({ timeout: 60_000 });
      await expect(card).toContainText("Read", { timeout: 30_000 });
      await card.scrollIntoViewIfNeeded();
      if (SHOTS) await sheet.screenshot({ path: `${SHOTS}/${p}job-running.png` });
      expect(await card.innerText()).not.toMatch(HAN);
      await expect(card).toHaveAttribute("data-status", "done", { timeout: 120_000 });
      if (SHOTS) await sheet.screenshot({ path: `${SHOTS}/${p}job-done.png` });
      expect(await card.innerText()).not.toMatch(HAN);
      await expect(sheet.getByText(/Background job done: turned 2 files into the review pack "Midterm pack"/)).toBeVisible({ timeout: 20_000 });
    });
});

/*
 * The admin console in English: sign in as the dev admin, switch the room to English, then walk every section on a
 * desktop and on a phone. Only the console's own text is checked (sidebar, headings, buttons, descriptions, column
 * headers); the users, rooms, files and logs it lists are data. Boxes must not overflow. Screenshots go to
 * NOOK_I18N_SHOTS (admin-<viewport>-<section>.png) when it is set.
 */
const ADMIN_EMAIL = "admin@nook.test";
const ADMIN_SECTIONS = [
  ["overview", "Overview"],
  ["users", "Users"],
  ["community", "Rooms & community"],
  ["storage", "Content & storage"],
  ["companion", "Companion"],
  ["settings", "Site settings"],
  ["system", "System"],
  ["audit", "Audit log"],
] as const;

/** The console's own text: the sidebar (minus its footer, which is the admin's name and email) and the section, minus rows of data. */
const adminChrome = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector<HTMLElement>("[data-admin]");
    if (!root) return "";
    const clean = (el: HTMLElement, drop: string) => {
      const c = el.cloneNode(true) as HTMLElement;
      c.querySelectorAll(drop).forEach((n) => n.remove());
      return c.innerText;
    };
    const side = root.firstElementChild as HTMLElement | null;
    const main = root.querySelector<HTMLElement>("main");
    // labels on the console's own controls; those inside lists name the people and models listed, which is data
    const labels = [...root.querySelectorAll<HTMLElement>("main [aria-label]:not(ul [aria-label], ol [aria-label])")].map((n) => n.getAttribute("aria-label") ?? "");
    return [side ? clean(side, "div.border-t") : "", main ? clean(main, "tbody, ul, ol, [data-user], [data-file], [data-room], [data-audit]") : "", ...labels].join("\n");
  });

test("the admin console in English: every section, on a desktop and a phone, shows no Chinese chrome", async ({ browser }) => {
  test.setTimeout(300_000);
  const shots = process.env.NOOK_I18N_SHOTS;
  if (shots) (await import("node:fs")).mkdirSync(shots, { recursive: true });
  for (const phone of [false, true]) {
    const name = phone ? "phone" : "desktop";
    const ctx = await browser.newContext(
      phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "en-US" } : { viewport: { width: 1440, height: 900 }, locale: "en-US" },
    );
    const page = await ctx.newPage();
    try {
      await page.goto("/");
      const signedIn = await page.evaluate(
        async (email) => (await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) })).status,
        ADMIN_EMAIL,
      );
      test.skip(signedIn !== 200, "needs DATABASE_URL and the dev admin account");
      await openRoom(page);
      await toEnglish(page);
      await page.keyboard.press("Escape");
      for (const [key, heading] of ADMIN_SECTIONS) {
        await page.goto(`/admin?s=${key}`);
        await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("main [aria-busy=true]")).toHaveCount(0, { timeout: 20_000 });
        await settled(page);
        await expect(page.locator("html")).toHaveAttribute("lang", "en");
        expect(await page.title(), `${name} ${key} title`).not.toMatch(HAN);
        expect(await adminChrome(page), `${name} ${key}`).not.toMatch(HAN);
        const over = await page.evaluate(() =>
          [document.querySelector("main"), ...document.querySelectorAll<HTMLElement>("main .card")]
            .filter((e): e is HTMLElement => !!e)
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map((e) => (e.textContent ?? "").slice(0, 40)),
        );
        expect(over, `${name} ${key}: overflowing boxes`).toEqual([]);
        if (shots) await page.screenshot({ path: `${shots}/admin-${name}-${key}.png`, fullPage: true });
      }
      await toChinese(page);
    } catch (e) {
      // the account goes back to Chinese either way; the error that matters is this one
      await toChinese(page).catch((c: Error) => console.warn("putting the account back in Chinese failed too:", c.message));
      throw e;
    } finally {
      await ctx.close();
    }
  }
});
