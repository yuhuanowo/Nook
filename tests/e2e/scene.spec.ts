import { expect, test } from "./fixtures";
import { openRoom, settled } from "./helpers";
import { adminPage, buildPack, importPack, removeScenes } from "./scene-pack-kit";

test.describe("scene", () => {
  test("a sound source in the art opens a card with a switch and its own volume", async ({ page }) => {
    await openRoom(page);
    const spot = page.locator('.nook-spot[aria-label="窗上的雨"]');
    await expect(spot).toBeVisible();
    await spot.click();
    const sw = page.locator("[data-radix-popper-content-wrapper] [role=switch]");
    const before = await sw.getAttribute("aria-checked");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
    const mix = await page.evaluate(() => JSON.parse(localStorage.getItem("nook-bridge") || "{}").state?.mix ?? {});
    expect(before === "true" ? (mix.rain ?? 0) : mix.rain).toBe(before === "true" ? 0 : 0.4);
  });

  test("no sound source sits on the clock digits", async ({ page }) => {
    await openRoom(page);
    const overlap = await page.evaluate(() => {
      const face = [...document.querySelectorAll(".nook-stage [role=timer]")].find((e) => {
        const r = e.getBoundingClientRect();
        return r.right > 0 && r.left < innerWidth;
      })!;
      const rs = [...face.children].map((k) => k.getBoundingClientRect());
      const box = { l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)), t: Math.min(...rs.map((r) => r.top)), b: Math.max(...rs.map((r) => r.bottom)) };
      return [...document.querySelectorAll(".nook-spot")].filter((s) => {
        const r = s.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        return x > box.l && x < box.r && y > box.t && y < box.b;
      }).length;
    });
    expect(overlap).toBe(0);
  });

  test("picking a city sets the real-weather location", async ({ page }) => {
    // the search goes through Nook's server (which asks the geocoder); the page never calls the geocoder itself
    const direct: string[] = [];
    page.on("request", (r) => r.url().includes("open-meteo.com") && direct.push(r.url()));
    await page.route("**/api/geo/search?**", (r) => r.fulfill({ json: { results: [{ id: 1, name: "台北市", latitude: 25.05, longitude: 121.53, country: "台灣" }] } }));
    await openRoom(page);
    await page.keyboard.press(",");
    await page.getByRole("dialog").getByText("場景與天氣", { exact: true }).first().click();
    await page.getByLabel("搜尋城市").fill("台北");
    await page.getByRole("button", { name: "搜尋" }).click();
    await page.getByRole("button", { name: /台北市/ }).click();
    await expect(page.getByRole("dialog").getByText("台北市", { exact: true })).toBeVisible();
    const loc = await page.evaluate(() => JSON.parse(localStorage.getItem("nook-bridge") || "{}").state?.location);
    expect(loc?.name).toBe("台北市");
    expect(direct).toEqual([]);
  });

  // pale art with dark type is not built in any more: the test brings its own, through a scene pack
  test("day to night is a slow dusk, not a cut — picture and type change together", async ({ page, browser }) => {
    test.setTimeout(90_000);
    const admin = await adminPage(browser);
    test.skip(!admin, "needs DATABASE_URL and an admin account");
    const pale = { id: `e2e${Math.random().toString(36).slice(2, 6)}-pale`, en: "Pale day", zh: "淡色白天", pale: true };
    expect((await importPack(admin!, await buildPack(admin!, [pale]))).status).toBe(200);
    try {
      await page.addInitScript((id) => {
        if (sessionStorage.getItem("seeded")) return;
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem(
          "nook-bridge",
          JSON.stringify({
            state: {
              sceneId: id,
              syncMode: "locked",
              locked: { hour: 12, precip: { kind: "none", intensity: 0 }, cloud: 0.2 },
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
      }, pale.id);
      await dusk(page, pale.zh);
    } finally {
      await removeScenes(admin!, [pale.id]);
    }
  });
});

async function dusk(page: import("@playwright/test").Page, name: string) {
  await openRoom(page);
  await expect(page.locator("canvas[role=img]").first()).toHaveAttribute("aria-label", `場景：${name}`, { timeout: 15_000 });
  await settled(page);
  const sample = () =>
    page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      const d = c.getContext("2d")!.getImageData(c.width / 2 - 200, c.height / 4, 400, 100).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      return { bright: sum / (d.length / 4) / 3, ink: document.documentElement.dataset.ink ?? "white" };
    });
  const noon = await sample();
  expect(noon.ink).toBe("dark");
  // every frame from here on, in the page: a slow machine stalls the clock between two samples taken
  // from outside (one half-second sample once caught most of the change), never the frames themselves
  await page.evaluate(() => {
    const w = window as unknown as { __dusk: { bright: number; ink: string; at: number }[] };
    w.__dusk = [];
    const c = document.querySelector("canvas")!;
    const g = c.getContext("2d")!;
    const tick = () => {
      const d = g.getImageData(c.width / 2 - 200, c.height / 4, 400, 100).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      w.__dusk.push({ bright: sum / (d.length / 4) / 3, ink: document.documentElement.dataset.ink ?? "white", at: performance.now() });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.keyboard.press(",");
  await page.getByRole("dialog").getByText("場景與天氣", { exact: true }).first().click();
  await page.getByRole("slider", { name: "場景時間" }).focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Escape");
  // well into the night: the type has been white for two seconds (the dusk goes on slowly after); by the
  // clock, not a frame count, which a slow machine stretches
  await page.waitForFunction(() => {
    const f = (window as unknown as { __dusk: { ink: string; at: number }[] }).__dusk;
    const flip = f.findIndex((x) => x.ink === "white");
    return flip >= 0 && f.slice(flip).every((x) => x.ink === "white") && f[f.length - 1].at - f[flip].at > 2000;
  });
  const raw = await page.evaluate(() => (window as unknown as { __dusk: { bright: number; ink: string }[] }).__dusk);
  // the scene itself moves (rain, a flicker): a 15-frame average takes that out
  const frames = raw.map((f, i) => {
    const near = raw.slice(Math.max(0, i - 7), i + 8);
    return { ink: f.ink, bright: near.reduce((n, x) => n + x.bright, 0) / near.length };
  });
  const night = frames.slice(-30).reduce((n, f) => n + f.bright, 0) / 30;
  const total = noon.bright - night;
  expect(total).toBeGreaterThan(30);
  // not a cut: frames land in the middle of the change. Counted on the raw frames (the average would
  // make in-between values out of a cut too); the scene's own flicker is a few % of the change, and the
  // dusk lasts seconds, so even a busy machine's few frames a second put many there
  const progress = (b: number) => (noon.bright - b) / total;
  expect(raw.filter((f) => progress(f.bright) > 0.2 && progress(f.bright) < 0.8).length).toBeGreaterThan(5);
  // and the type changes with it: dark while the picture is still mostly day, white from then on to night
  expect(frames.filter((f) => progress(f.bright) < 0.15).every((f) => f.ink === "dark")).toBe(true);
  const flip = frames.findIndex((f) => f.ink === "white");
  expect(progress(frames[flip].bright)).toBeGreaterThan(0.2);
  expect(frames.slice(flip).every((f) => f.ink === "white")).toBe(true);
}

test("畫面品質: a GPU-less browser is guessed low (no frosted glass, fewer pixels); high by hand draws more", async ({ page }) => {
  // a machine with no WebGL at all, whatever this one has (a Mac's headless browser has its GPU; CI's draws in software)
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  await openRoom(page);
  // no WebGL: auto picks low
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.quality)).toBe("low");
  const blurOf = () => page.evaluate(() => getComputedStyle(document.querySelector("[class*='backdrop-blur']")!).backdropFilter);
  await page.keyboard.press("t"); // a panel with frosted glass
  expect(await blurOf()).toBe("none");
  await page.keyboard.press("Escape");
  await page.keyboard.press(",");
  const d = page.getByRole("dialog");
  await d.getByText("外觀", { exact: true }).first().click();
  await expect(d.getByRole("combobox", { name: "畫面品質" })).toContainText("自動（現在：低）");
  await d.getByRole("combobox", { name: "畫面品質" }).click();
  await page.getByRole("option", { name: "高", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.quality)).toBe("high");
});
