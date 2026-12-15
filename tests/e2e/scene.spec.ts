import { expect, test } from "@playwright/test";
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
    await page.route("https://geocoding-api.open-meteo.com/**", (r) => r.fulfill({ json: { results: [{ name: "台北市", latitude: 25.05, longitude: 121.53, country: "台灣" }] } }));
    await openRoom(page);
    await page.keyboard.press(",");
    await page.getByRole("dialog").getByText("場景與天氣", { exact: true }).first().click();
    await page.getByLabel("搜尋城市").fill("台北");
    await page.getByRole("button", { name: "搜尋" }).click();
    await page.getByRole("button", { name: /台北市/ }).click();
    await expect(page.getByRole("dialog").getByText("台北市", { exact: true })).toBeVisible();
    const loc = await page.evaluate(() => JSON.parse(localStorage.getItem("nook-bridge") || "{}").state?.location);
    expect(loc?.name).toBe("台北市");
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
  await page.keyboard.press(",");
  await page.getByRole("dialog").getByText("場景與天氣", { exact: true }).first().click();
  await page.getByRole("slider", { name: "場景時間" }).focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Escape");
  const steps: { bright: number; ink: string }[] = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(500); // time under test: the scene darkens gradually, sampled every half second
    steps.push(await sample());
  }
  // it darkens over several samples (no single jump does most of the change)
  const total = noon.bright - steps[steps.length - 1].bright;
  expect(total).toBeGreaterThan(30);
  let prev = noon.bright;
  for (const s of steps) {
    expect(prev - s.bright).toBeLessThan(total * 0.5);
    prev = s.bright;
  }
  // the type is still dark half a second in, and white by the end
  expect(steps[0].ink).toBe("dark");
  expect(steps[steps.length - 1].ink).toBe("white");
}
