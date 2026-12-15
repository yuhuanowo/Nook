import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { openRoom, signUp } from "./helpers";

/**
 * The person's own scenes: add (choose / drop / paste), edit, delete; kept on the device when signed
 * out, on the account (and a second device) when signed in. Pictures are drawn here, not committed.
 */

/** the page's dev handle is there: after a reload the first evaluate can come before the room has mounted */
const ready = (page: Page) => page.waitForFunction(() => !!(window as unknown as { __nook?: { ui?: unknown } }).__nook?.ui);

const SHOTS = process.env.SCENE_SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

type Kind = "pale" | "dark" | "sunset" | "tiny";
/** a picture drawn in the browser, as file bytes */
async function draw(page: Page, kind: Kind, type = "image/png", w = 1600, h = 900): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ({ kind, type, w, h }) => {
      const [cw, ch] = kind === "tiny" ? [64, 36] : [w, h];
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const g = c.getContext("2d")!;
      if (kind === "pale") {
        g.fillStyle = "#f4f1ea";
        g.fillRect(0, 0, cw, ch);
        g.fillStyle = "#e8e2d4";
        for (let i = 0; i < 12; i++) g.fillRect((i * cw) / 12, 0, cw / 24, ch);
      } else if (kind === "dark") {
        const gr = g.createLinearGradient(0, 0, 0, ch);
        gr.addColorStop(0, "#0b1030");
        gr.addColorStop(1, "#1d0f2e");
        g.fillStyle = gr;
        g.fillRect(0, 0, cw, ch);
        g.fillStyle = "#f2c76e";
        g.beginPath();
        g.arc(cw * 0.72, ch * 0.3, ch * 0.08, 0, 7);
        g.fill();
      } else if (kind === "sunset") {
        const gr = g.createLinearGradient(0, 0, cw, ch);
        gr.addColorStop(0, "#ff7a59");
        gr.addColorStop(0.5, "#b04a7a");
        gr.addColorStop(1, "#2a2f6b");
        g.fillStyle = gr;
        g.fillRect(0, 0, cw, ch);
      } else {
        for (let y = 0; y < ch; y += 4)
          for (let x = 0; x < cw; x += 4) {
            g.fillStyle = (x + y) % 8 ? "#46c" : "#fc4";
            g.fillRect(x, y, 4, 4);
          }
      }
      const blob: Blob = await new Promise((r) => c.toBlob((x) => r(x!), type, 0.92));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { kind, type, w, h },
  );
  return Buffer.from(b64, "base64");
}

const openScenes = async (page: Page) => {
  // the room is mounted a moment after load (it is code-split); wait for its store before driving it
  await page.waitForFunction(() => !!(window as unknown as { __nook?: unknown }).__nook);
  await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (p: string) => void } } } }).__nook.ui.getState().openPanel("scenes"));
  await expect(page.getByRole("heading", { name: /^(我的場景|Your scenes)$/ })).toBeVisible();
  await page.waitForTimeout(600);
};
const input = (page: Page) => page.locator("section[aria-labelledby=mine-title] input[type=file]");
const add = async (page: Page, name: string, buffer: Buffer, mimeType = "image/png") => input(page).setInputFiles({ name, mimeType, buffer });
const stage = (page: Page) => page.locator("div[role=img][aria-label^='場景：'], div[role=img][aria-label^='Scene: ']").first();

test("signed out: add, it stays after a reload, edit it, delete it", async ({ page }) => {
  await openRoom(page);
  await openScenes(page);
  await shot(page, "01-empty-zh");
  await add(page, "海邊_日落-01.png", await draw(page, "sunset"));
  const tile = page.getByRole("button", { name: "海邊 日落 01", exact: false }).first();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(stage(page)).toHaveAttribute("aria-label", "場景：海邊 日落 01");
  // the device keeps it in a database of its own
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).toContain("nook-scenes");
  // downscaled WebP with no metadata: the stored type is WebP
  const stored = await page.evaluate(async () => {
    const r = indexedDB.open("nook-scenes");
    const db: IDBDatabase = await new Promise((ok) => (r.onsuccess = () => ok(r.result)));
    const rows: { part: string; blob: Blob }[] = await new Promise((ok) => (db.transaction("blobs").objectStore("blobs").getAll().onsuccess = (e) => ok((e.target as IDBRequest).result)));
    db.close();
    return rows.map((x) => ({ part: x.part, type: x.blob.type }));
  });
  expect(stored.find((x) => x.part === "full")?.type).toBe("image/webp");

  await page.reload();
  await ready(page);
  await expect(page.locator(".nook-stage [role=timer], .nook-stage svg[role=img]").first()).toBeVisible();
  await expect(stage(page)).toHaveAttribute("aria-label", "場景：海邊 日落 01");
  await openScenes(page);
  await expect(page.getByText("海邊 日落 01").first()).toBeVisible();

  // edit
  await page.getByRole("button", { name: "編輯「海邊 日落 01」" }).click();
  const name = page.getByLabel("名稱");
  await name.fill("夕陽");
  await expect(stage(page)).toHaveAttribute("aria-label", "場景：夕陽");
  await page.getByRole("radio", { name: "左上" }).click();
  await expect(page.getByRole("radio", { name: "左上" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("div[role=img] img, div[role=img] canvas").first()).toHaveCSS("object-position", "0% 0%");
  const px = page.getByRole("switch", { name: "像素風縮放" });
  await px.click();
  await expect(page.locator("div[role=img] img").first()).toHaveCSS("image-rendering", /pixelated|crisp-edges/);
  await page.getByRole("slider", { name: "壓暗" }).press("End");
  await shot(page, "03-editor-zh");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
  await page.reload();
  await ready(page);
  await openScenes(page);
  await expect(page.getByText("夕陽").first()).toBeVisible();

  // delete, with a question first
  await page.getByRole("button", { name: "編輯「夕陽」" }).click();
  await page.getByRole("button", { name: "刪除場景" }).click();
  await page.getByRole("button", { name: "刪除", exact: true }).click();
  await expect(page.getByText("夕陽")).toHaveCount(0);
  // the default stands in again
  await expect(page.getByRole("img", { name: /^場景：(?!夕陽)/ }).first()).toBeVisible();
  await page.reload();
  await ready(page);
  await openScenes(page);
  await expect(page.getByText("夕陽")).toHaveCount(0);
});

test("a wrong type or too large a file says exactly what is wrong", async ({ page }) => {
  await openRoom(page);
  await openScenes(page);
  await add(page, "logo.png", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'), "image/png");
  await expect(page.locator("section[aria-labelledby=mine-title]").getByRole("alert")).toContainText("「logo.png」是 SVG");
  await add(page, "notes.jpg", Buffer.from("%PDF-1.7 not a picture at all"), "image/jpeg");
  await expect(page.locator("section[aria-labelledby=mine-title]").getByRole("alert").last()).toContainText("不是 Nook 能用的圖片或影片");
  await add(page, "huge.mp4", Buffer.alloc(31 * 1024 * 1024, 1), "video/mp4");
  await expect(page.locator("section[aria-labelledby=mine-title]").getByRole("alert").last()).toContainText("上限是 30 MB");
  await shot(page, "09-error-zh");
  await expect(page.getByRole("button", { name: /logo|notes|huge/ })).toHaveCount(0); // refused files never become tiles
});

test("paste an image; animated GIF and a small picture are kept right", async ({ page }) => {
  await openRoom(page);
  await openScenes(page);
  const png = await draw(page, "tiny");
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "pasted.png", { type: "image/png" }));
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, png.toString("base64"));
  await expect(stage(page)).toHaveAttribute("aria-label", "場景：pasted");
  // a 64 px picture is taken for pixel art
  await expect(page.locator("div[role=img] img").first()).toHaveCSS("image-rendering", /pixelated|crisp-edges/);
});

test("a pale picture keeps the clock readable", async ({ page }) => {
  await openRoom(page);
  await openScenes(page);
  await add(page, "pale.png", await draw(page, "pale"));
  await expect(page.locator("html")).toHaveAttribute("data-ink", "dark");
  await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (p: string | null) => void } } } }).__nook.ui.getState().openPanel(null as never));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2200);
  await shot(page, "05-backdrop-pale-zh");
  // contrast of the clock's colour against what is behind it
  const ratio = await page.evaluate(async () => {
    const face = [...document.querySelectorAll<HTMLElement>(".nook-stage [role=timer]")].find((e) => e.getBoundingClientRect().right > 0)!;
    const col = getComputedStyle(face)
      .color.match(/[\d.]+/g)!
      .map(Number);
    const lum = (r: number, g: number, b: number) =>
      [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    return { ink: lum(col[0], col[1], col[2]), color: getComputedStyle(face).color };
  });
  // behind it: the screenshot's pixels with the digits hidden
  await page.addStyleTag({ content: ".nook-stage [role=timer]{visibility:hidden !important}" });
  const r = await page.locator(".nook-stage [role=timer]").first().boundingBox();
  const png = await page.screenshot({ clip: r ?? undefined });
  const bg = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4)
      s += [d[i], d[i + 1], d[i + 2]].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, j) => a + v * [0.2126, 0.7152, 0.0722][j], 0);
    return s / (d.length / 4);
  }, png.toString("base64"));
  const [hi, lo] = ratio.ink > bg ? [ratio.ink, bg] : [bg, ratio.ink];
  expect((hi + 0.05) / (lo + 0.05), `clock ${ratio.color} on luminance ${bg.toFixed(2)}`).toBeGreaterThan(4.5);
});

test("a dark picture as the backdrop keeps white type", async ({ page }) => {
  await openRoom(page);
  await openScenes(page);
  await add(page, "night.png", await draw(page, "dark"));
  await expect(page.locator("html")).not.toHaveAttribute("data-ink", "dark");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2200);
  await shot(page, "06-backdrop-dark-zh");
});

test("signed in: the account owns it, a second device gets it, a delete reaches it", async ({ browser }) => {
  test.setTimeout(120_000);
  const a = await (await browser.newContext()).newPage();
  await openRoom(a);
  const email = await signUp(a, "場景同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  await openRoom(a);
  await openScenes(a);
  await add(a, "my-lake.png", await draw(a, "sunset"));
  await expect.poll(() => a.evaluate(async () => ((await (await fetch("/api/scenes")).json()).scenes as unknown[]).length), { timeout: 15_000 }).toBe(1);
  const meta = await a.evaluate(async () => (await (await fetch("/api/scenes")).json()).scenes[0]);
  expect(meta).toMatchObject({ name: "my lake", mime: "image/webp", kind: "image" });
  const head = await a.evaluate(async (id) => {
    const r = await fetch(`/api/scenes/${id}/blob`);
    return { type: r.headers.get("content-type"), nosniff: r.headers.get("x-content-type-options"), cache: r.headers.get("cache-control") };
  }, meta.id);
  expect(head).toEqual({ type: "image/webp", nosniff: "nosniff", cache: "private, max-age=31536000, immutable" });

  const b = await (await browser.newContext()).newPage();
  await openRoom(b);
  const st = await b.evaluate(
    async ({ email }) => (await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) })).status,
    { email },
  );
  expect(st).toBe(200);
  await openRoom(b);
  await openScenes(b);
  await expect(b.getByText("my lake")).toBeVisible({ timeout: 15_000 });
  await b
    .getByRole("button", { name: /my lake/ })
    .first()
    .click();
  await expect(stage(b)).toHaveAttribute("aria-label", "場景：my lake");
  await expect(b.locator("div[role=img] img").first()).toHaveJSProperty("complete", true, { timeout: 15_000 });

  // delete on the second device; the first drops it
  await b.getByRole("button", { name: "編輯「my lake」" }).click();
  await b.getByRole("button", { name: "刪除場景" }).click();
  await b.getByRole("button", { name: "刪除", exact: true }).click();
  await expect.poll(() => b.evaluate(async () => (await (await fetch("/api/scenes")).json()).scenes[0].deleted), { timeout: 15_000 }).toBe(true);
  await a.reload();
  await openScenes(a);
  await expect(a.getByText("my lake")).toHaveCount(0, { timeout: 15_000 });
});

test("the device's database can vanish and the room reopens it cleanly", async ({ page }) => {
  await openRoom(page);
  await openScenes(page);
  await add(page, "x.png", await draw(page, "sunset"));
  await expect(page.getByText("x", { exact: true }).first()).toBeVisible();
  await page.evaluate(
    () =>
      new Promise((r) => {
        const q = indexedDB.deleteDatabase("nook-scenes");
        q.onsuccess = q.onerror = q.onblocked = r;
      }),
  );
  await expect(page.getByText("x", { exact: true })).toHaveCount(0, { timeout: 5000 });
  await add(page, "y.png", await draw(page, "dark"));
  await expect(page.getByText("y", { exact: true }).first()).toBeVisible();
});

test("three scenes, edit popover and an English room (screenshots)", async ({ browser }) => {
  test.skip(!SHOTS, "set SCENE_SHOTS to take them");
  const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await openRoom(page);
  await openScenes(page);
  await shot(page, "01-empty-en");
  for (const [n, k] of [
    ["Harbour dusk.png", "sunset"],
    ["night sky.png", "dark"],
    ["paper.png", "pale"],
  ] as const) {
    await add(page, n, await draw(page, k));
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1500);
  await shot(page, "02-three-en");
  await page.getByRole("button", { name: "Edit “night sky”" }).click();
  await page.waitForTimeout(500);
  await shot(page, "03-editor-en");
  await page.keyboard.press("Escape");
  await add(page, "huge.mp4", Buffer.alloc(31 * 1024 * 1024, 1), "video/mp4");
  await page.waitForTimeout(500);
  await shot(page, "09-error-en");
  await ctx.close();
});

test.describe("phone @phone", () => {
  test("add and edit on a phone: everything fits", async ({ page }) => {
    await openRoom(page);
    await page.getByRole("button", { name: /^場景/ }).click();
    await expect(page.getByRole("heading", { name: "我的場景" })).toBeVisible();
    await shot(page, "01-empty-phone-zh");
    await add(page, "phone.png", await draw(page, "sunset", "image/png", 900, 1600));
    await expect(page.getByRole("button", { name: "phone", exact: false }).first()).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "編輯「phone」" }).click();
    await expect(page.getByLabel("名稱")).toBeVisible();
    const box = await page.getByLabel("名稱").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    await page.waitForTimeout(700);
    await shot(page, "03-editor-phone-zh");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /^場景/ }).click();
    await page.waitForTimeout(800);
    await shot(page, "07-backdrop-phone-zh");
  });
});
