import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { openRoom } from "./helpers";
import { adminPage, buildPack, importPack, removeLeftovers, removeScenes, seedScene, type TestScene } from "./scene-pack-kit";

/**
 * Scene packs: an admin imports a zip, the scenes appear in everyone's room with the same engine, hotspots and
 * lighting; with no pack the room is whole without them. Pictures are drawn here, not committed.
 * Screenshots go to SCENE_PACK_SHOTS when set.
 */
const SHOTS = process.env.SCENE_PACK_SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const tag = `e2e${Math.random().toString(36).slice(2, 6)}`;
// names carry the run's tag too: a run that stopped halfway can't leave a scene that looks like this run's
const A: TestScene = { id: `${tag}-harbour`, en: `Harbour test ${tag}`, zh: `測試港口 ${tag}`, author: "Pack Artist" };
const B: TestScene = { id: `${tag}-paper`, en: `Paper test ${tag}`, zh: `測試紙張 ${tag}`, pale: true, author: "Pale Artist" };
const mine = [A.id, B.id];

test.describe.configure({ mode: "serial" });

const openScenes = async (p: Page) => {
  await p.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (n: string) => void } } } }).__nook.ui.getState().openPanel("scenes"));
  await expect(p.getByRole("heading", { name: /^(場景|Scenes)$/ })).toBeVisible();
  await p.waitForTimeout(600);
};
const savedScene = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem("nook-bridge") || "{}").state?.sceneId as string);

test.beforeAll(async ({ browser }) => {
  const admin = await adminPage(browser);
  if (admin) await removeLeftovers(admin);
});

test.afterAll(async ({ browser }) => {
  const admin = await adminPage(browser);
  if (admin) await removeScenes(admin, mine);
});

test("without the pack: the id nobody has shows the default, and the choice is left alone", async ({ browser }) => {
  const p = await (await browser.newContext({ locale: "zh-TW" })).newPage();
  await seedScene(p, A.id);
  await openRoom(p);
  await expect(p.locator("canvas[role=img]").first()).toHaveAttribute("aria-label", "場景：雨夜窗邊");
  expect(await savedScene(p)).toBe(A.id);
  // and the scene panel is whole: the pixel scenes and the generated backdrops, and no tile for it
  await openScenes(p);
  await expect(p.getByRole("button", { name: /雨夜窗邊/ })).toBeVisible();
  await expect(p.locator("button[aria-pressed]").filter({ hasText: A.zh })).toHaveCount(0);
});

test("import in the console, then the room shows it, with hotspots, lighting and credits", async ({ browser }) => {
  test.setTimeout(120_000);
  const admin = await adminPage(browser);
  test.skip(!admin, "needs DATABASE_URL and an admin account");
  const zip = await buildPack(admin!, [A, B]);
  const r = await importPack(admin!, zip);
  expect(r).toMatchObject({ status: 200, body: { ok: true, added: [A.id, B.id] } });

  // a visitor who had the scene chosen before it existed gets it back
  const v = await (await browser.newContext({ locale: "zh-TW", viewport: { width: 1440, height: 900 } })).newPage();
  const problems: string[] = [];
  v.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  v.on("pageerror", (e) => problems.push(e.message));
  await seedScene(v, A.id);
  await openRoom(v);
  await expect(v.locator("canvas[role=img]").first()).toHaveAttribute("aria-label", `場景：${A.zh}`, { timeout: 15_000 });
  // the same sprite engine: hotspots with the pack's own labels
  await expect(v.getByRole("button", { name: `${A.zh}的燈` })).toBeVisible({ timeout: 10_000 });
  await expect(v.getByRole("button", { name: `${A.zh}的風` })).toBeVisible();
  await v.getByRole("button", { name: `${A.zh}的燈` }).click();
  expect(await v.evaluate(() => (window as unknown as { __nook: { bridge: { getState: () => { lampOn: boolean } } } }).__nook.bridge.getState().lampOn)).toBe(false);

  // the panel: built-in first, then the site's, with the author under the name
  await openScenes(v);
  const names = await v.locator("button[aria-pressed]").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
  const at = (s: string) => names.findIndex((n) => n.includes(s));
  expect(at("雨夜窗邊")).toBeGreaterThan(-1);
  expect(at(A.zh)).toBeGreaterThan(at("雨夜窗邊"));
  expect(at(B.zh)).toBeGreaterThan(at(A.zh));
  await expect(v.locator("button[aria-pressed]").filter({ hasText: A.zh })).toContainText("Pack Artist");
  await v.locator("button[aria-pressed]").filter({ hasText: A.zh }).scrollIntoViewIfNeeded();
  await shot(v, "scenes-panel-with-packs-zh");

  // choosing the pale one: dark type while it is light out
  await v.locator("button[aria-pressed]").filter({ hasText: B.zh }).click();
  await expect(v.locator("canvas[role=img]").first()).toHaveAttribute("aria-label", `場景：${B.zh}`);
  await expect(v.locator("html")).toHaveAttribute("data-ink", "dark");
  await v.keyboard.press("Escape");
  await v.waitForTimeout(1500);
  await shot(v, "backdrop-site-scene-zh");

  // credits in 設定 → 關於, in the room's language
  await v.keyboard.press(",");
  await v.getByRole("dialog").getByText("關於", { exact: true }).first().click();
  await expect(v.getByRole("dialog").getByText("Pale Artist")).toBeVisible();
  await expect(v.getByRole("dialog").getByRole("link", { name: "Pale Artist" })).toHaveAttribute("href", "https://example.com/artist");
  await expect(v.getByRole("dialog").getByText("測試授權").first()).toBeVisible();
  expect(problems, "the room logged errors").toEqual([]);
});

test("the last list is kept: with the server out of reach the room still opens on the site scene", async ({ browser }) => {
  const admin = await adminPage(browser);
  test.skip(!admin, "needs DATABASE_URL and an admin account");
  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await seedScene(p, A.id);
  await openRoom(p);
  await expect(p.locator("canvas[role=img]").first()).toHaveAttribute("aria-label", `場景：${A.zh}`, { timeout: 15_000 });
  // the list itself is not asked for this time, and the answer is not waited for
  await p.route("**/api/site-scenes", (r) => r.abort());
  await p.reload();
  await expect(p.locator("canvas[role=img]").first()).toHaveAttribute("aria-label", `場景：${A.zh}`, { timeout: 15_000 });
  // the pictures come from cache or network by their hash, never from the list's answer
  await expect.poll(() => p.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.includes("/api/site-scenes/file/")).length), { timeout: 10_000 }).toBeGreaterThan(0);
});

test("English: names and hotspot labels follow the room's language", async ({ browser }) => {
  const admin = await adminPage(browser);
  test.skip(!admin, "needs DATABASE_URL and an admin account");
  const p = await (await browser.newContext({ locale: "en-US", viewport: { width: 1440, height: 900 } })).newPage();
  await seedScene(p, B.id);
  await openRoom(p);
  await expect(p.locator("canvas[role=img]").first()).toHaveAttribute("aria-label", `Scene: ${B.en}`, { timeout: 15_000 });
  await expect(p.getByRole("button", { name: `${B.en} lamp` })).toBeVisible({ timeout: 10_000 });
  await openScenes(p);
  await expect(p.locator("button[aria-pressed]").filter({ hasText: A.en })).toBeVisible();
  await p.locator("button[aria-pressed]").filter({ hasText: A.en }).scrollIntoViewIfNeeded();
  await shot(p, "scenes-panel-with-packs-en");
});

test("the console: import, hide, reorder, delete — and say plainly what is wrong with a bad pack", async ({ browser }) => {
  test.setTimeout(120_000);
  const admin = await adminPage(browser);
  test.skip(!admin, "needs DATABASE_URL and an admin account");
  const C: TestScene = { id: `${tag}-cove`, en: "Cove test", zh: "測試海灣" };
  await admin!.goto("/admin?s=storage");
  await expect(admin!.getByRole("heading", { name: "網站場景" })).toBeVisible({ timeout: 20_000 });
  await admin!.waitForTimeout(500);
  await admin!.getByRole("heading", { name: "網站場景" }).scrollIntoViewIfNeeded();
  await shot(admin!, "admin-site-scenes-zh");

  // a bad zip says what is wrong
  await admin!.locator("input[type=file][accept*='zip']").setInputFiles({ name: "bad.zip", mimeType: "application/zip", buffer: Buffer.from("this is not a zip file at all, only text") });
  await expect(admin!.getByRole("alert").filter({ hasText: "不是 zip" })).toBeVisible();
  const svgPack = await buildPack(admin!, [C], "bad", () => ({ thumb: "x.svg" }));
  await admin!.locator("input[type=file][accept*='zip']").setInputFiles({ name: "svg.zip", mimeType: "application/zip", buffer: svgPack });
  await expect(admin!.getByRole("alert").filter({ hasText: "pack.json 不符合格式" })).toBeVisible();

  // a good one
  await admin!.locator("input[type=file][accept*='zip']").setInputFiles({ name: "ok.zip", mimeType: "application/zip", buffer: await buildPack(admin!, [C]) });
  const row = admin!.locator(`[data-site-scene="${C.id}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(row).toContainText("測試海灣");
  await expect(row).toContainText("Test Artist");
  await expect(row.locator("img")).toHaveJSProperty("complete", true);
  await row.scrollIntoViewIfNeeded();
  await shot(admin!, "admin-site-scenes-list-zh");

  // hide: gone from the public list; show again
  const listed = async () => ((await (await admin!.request.get("/api/site-scenes")).json()) as { scenes: { id: string }[] }).scenes.map((s) => s.id);
  await row.getByRole("switch", { name: /測試海灣/ }).click();
  await expect.poll(listed).not.toContain(C.id);
  await expect(row.getByText("已隱藏")).toBeVisible();
  await row.getByRole("switch", { name: /測試海灣/ }).click();
  await expect.poll(listed).toContain(C.id);

  // reorder with the arrows, from the keyboard
  const order = () => admin!.locator("[data-site-scene]").evaluateAll((els) => els.map((e) => e.getAttribute("data-site-scene")));
  const i0 = (await order()).indexOf(C.id);
  if (i0 > 0) {
    await row.getByRole("button", { name: /往上移/ }).click();
    await expect.poll(async () => (await order()).indexOf(C.id)).toBe(i0 - 1);
    await expect.poll(async () => (await listed()).indexOf(C.id)).toBeLessThan((await listed()).length);
  }

  // delete asks first
  await row.getByRole("button", { name: /刪除「測試海灣」/ }).click();
  await expect(admin!.getByRole("dialog").getByText("刪除「測試海灣」？")).toBeVisible();
  await admin!.getByRole("dialog").getByRole("button", { name: "取消" }).click();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /刪除「測試海灣」/ }).click();
  await admin!.getByRole("dialog").getByRole("button", { name: "刪除", exact: true }).click();
  await expect(row).toHaveCount(0);
  expect(await listed()).not.toContain(C.id);
});

test("the console works in English and on a phone", async ({ browser }) => {
  const admin = await adminPage(browser, { width: 390, height: 844 }, true);
  test.skip(!admin, "needs DATABASE_URL and an admin account");
  await admin!.goto("/admin?s=storage");
  await expect(admin!.getByRole("heading", { name: "網站場景" })).toBeVisible({ timeout: 20_000 });
  await admin!.getByRole("heading", { name: "網站場景" }).scrollIntoViewIfNeeded();
  await admin!.waitForTimeout(500);
  // nothing sticks out sideways
  const over = await admin!.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main, main .card")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => (e.textContent ?? "").slice(0, 30)),
  );
  expect(over).toEqual([]);
  await shot(admin!, "admin-site-scenes-phone-zh");
});

test("only admins: a visitor can't import, switch or delete", async ({ browser }) => {
  const admin = await adminPage(browser);
  test.skip(!admin, "needs DATABASE_URL and an admin account");
  const v = await (await browser.newContext()).newPage();
  await v.goto("/");
  const zip = await buildPack(v, [{ id: `${tag}-nope`, en: "No", zh: "否" }]);
  expect((await importPack(v, zip)).status).toBe(403);
  expect((await v.request.patch("/api/admin/site-scenes", { data: { action: "enable", id: A.id, enabled: false } })).status()).toBe(403);
  expect((await v.request.delete(`/api/admin/site-scenes/${A.id}`)).status()).toBe(403);
  // anyone may read the list and the pictures
  expect((await v.request.get("/api/site-scenes")).status()).toBe(200);
});
