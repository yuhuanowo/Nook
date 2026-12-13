import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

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
  await d.getByRole("button", { name, exact: true }).click();
}

/** a settings section: its button, or, on a phone, the dropdown that lists them */
async function pickSection(page: Page, name: RegExp) {
  const d = page.getByRole("dialog");
  const button = d.getByRole("button", { name }).first();
  if (await button.isVisible().catch(() => false)) return button.click();
  await d.getByRole("combobox").first().click();
  await page.getByRole("option", { name }).first().click();
}

async function toEnglish(page: Page) {
  await page.getByRole("button", { name: /^設定/ }).click();
  const d = page.getByRole("dialog");
  await pickSection(page, /^外觀/);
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
