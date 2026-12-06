import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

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
    expect(before === "true" ? mix.rain ?? 0 : mix.rain).toBe(before === "true" ? 0 : 0.4);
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
    await page.route("https://geocoding-api.open-meteo.com/**", (r) =>
      r.fulfill({ json: { results: [{ name: "台北市", latitude: 25.05, longitude: 121.53, country: "台灣" }] } }),
    );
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
});
