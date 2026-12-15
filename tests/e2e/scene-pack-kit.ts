import { expect, type Browser, type Page } from "@playwright/test";
import JSZip from "jszip";
import { ensureAdmin } from "./admin-grant";

/*
 * Scene packs for tests: the pictures are drawn in the browser and zipped here, so no art is committed.
 * Everything goes through the real admin API with a real admin session.
 */
const ADMIN = "admin@nook.test";

export interface TestScene {
  id: string;
  en: string;
  zh: string;
  /** pale art with dark type by day */
  pale?: boolean;
  author?: string;
}

/** A sheet of 2×2 frames of 64×36 and a 16:9 thumb, as PNG bytes. */
async function draw(page: Page, w: number, h: number, frames: number, hue: number, pale: boolean) {
  const b64 = await page.evaluate(
    async ({ w, h, frames, hue, pale }) => {
      const cols = frames === 1 ? 1 : 2;
      const c = document.createElement("canvas");
      c.width = w * cols;
      c.height = h * Math.ceil(frames / cols);
      const g = c.getContext("2d")!;
      for (let f = 0; f < frames; f++) {
        const x = (f % cols) * w;
        const y = Math.floor(f / cols) * h;
        g.fillStyle = pale ? `hsl(${hue} 30% ${92 - f * 2}%)` : `hsl(${hue + f * 12} 60% ${30 + f * 4}%)`;
        g.fillRect(x, y, w, h);
        g.fillStyle = pale ? "#fff" : "#ffd59a";
        g.fillRect(x + 6 + f * 8, y + 8, 10, 10);
      }
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { w, h, frames, hue, pale },
  );
  return Buffer.from(b64, "base64");
}

function manifestScene(s: TestScene, over: Record<string, unknown> = {}) {
  return {
    id: s.id,
    names: { "zh-TW": s.zh, en: s.en },
    width: 64,
    height: 36,
    frameMs: 200,
    frameCount: 4,
    columns: 2,
    loop: [0, 3],
    depicts: s.pale ? "day" : "night",
    layers: [{ id: "bg", src: `${s.id}/sheet.png`, kind: "loop" }],
    hotspots: [
      { id: "lamp", x: 12, y: 12, label: { "zh-TW": `${s.zh}的燈`, en: `${s.en} lamp` }, action: "lamp" },
      { id: "wind", x: 50, y: 14, label: { "zh-TW": `${s.zh}的風`, en: `${s.en} wind` }, action: "sound", sound: "wind" },
    ],
    presence: [{ x: 20, y: 28 }],
    light: "#ffc89a",
    ...(s.pale ? { ink: { color: "#24485c", accent: "#c94f78" } } : {}),
    dim: 0.1,
    thumb: `${s.id}/thumb.png`,
    focus: { x: 32, y: 18 },
    credit: { author: s.author ?? "Test Artist", url: "https://example.com/artist", title: `${s.en} (original)`, licence: { "zh-TW": "測試授權", en: "Test licence" } },
    ...over,
  };
}

/** A pack zip with these scenes (pictures drawn in `page`). */
export async function buildPack(page: Page, scenes: TestScene[], name = "E2E pack", over: (s: TestScene) => Record<string, unknown> = () => ({})): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("pack.json", JSON.stringify({ format: 1, name, scenes: scenes.map((s) => manifestScene(s, over(s))) }));
  let hue = 20;
  for (const s of scenes) {
    zip.file(`${s.id}/sheet.png`, await draw(page, 64, 36, 4, (hue += 60), !!s.pale));
    zip.file(`${s.id}/thumb.png`, await draw(page, 160, 90, 1, hue, !!s.pale));
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function importPack(page: Page, zip: Buffer) {
  const r = await page.request.post("/api/admin/site-scenes", { multipart: { pack: { name: "pack.zip", mimeType: "application/zip", buffer: zip } } });
  return { status: r.status(), body: (await r.json()) as { ok: boolean; error?: string; detail?: string; added?: string[]; updated?: string[] } };
}

export async function removeScenes(page: Page, ids: string[]) {
  for (const id of ids) await page.request.delete(`/api/admin/site-scenes/${encodeURIComponent(id)}`);
}

/** Scenes an earlier run imported and never removed (it stopped halfway): tests start from a site without them. */
export async function removeLeftovers(page: Page, keep: string[] = []) {
  const r = await page.request.get("/api/site-scenes");
  const ids = ((await r.json()) as { scenes: { id: string }[] }).scenes.map((s) => s.id).filter((id) => /^e2e[a-z0-9]{4}-/.test(id) && !keep.includes(id));
  await removeScenes(page, ids);
}

/** A browser signed in as the test admin (null when there is no database). */
export async function adminPage(browser: Browser, viewport = { width: 1440, height: 900 }, phone = false): Promise<Page | null> {
  const ctx = await browser.newContext(phone ? { viewport, isMobile: true, hasTouch: true, locale: "zh-TW" } : { viewport, locale: "zh-TW" });
  const page = await ctx.newPage();
  await page.goto("/");
  if (!(await ensureAdmin(page, ADMIN, "管理員"))) return null;
  const status = await page.evaluate(async (email) => {
    const body = (x: object) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(x) });
    const up = await fetch("/api/auth/sign-up/email", body({ email, password: "password123", name: "管理員" }));
    return up.ok ? up.status : (await fetch("/api/auth/sign-in/email", body({ email, password: "password123" }))).status;
  }, ADMIN);
  expect(status).toBe(200);
  return page;
}

/** Seed the room's saved state before it loads (once per tab). */
export async function seedScene(page: Page, sceneId: string, hour = 12) {
  await page.addInitScript(
    ({ sceneId, hour }) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(
        "nook-bridge",
        JSON.stringify({
          state: {
            sceneId,
            syncMode: "locked",
            locked: { hour, precip: { kind: "none", intensity: 0 }, cloud: 0.2 },
            mix: {},
            soundOn: false,
            masterVolume: 0.8,
            windowOpen: true,
            lampOn: true,
            followWeatherSound: true,
            location: null,
            weather: null,
            style: "pixel",
            quality: "auto",
            timeOffsetMs: 0,
          },
          version: 1,
        }),
      );
    },
    { sceneId, hour },
  );
}
