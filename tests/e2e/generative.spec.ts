import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

const float = (page: import("@playwright/test").Page) => page.getByRole("toolbar", { name: "正在播放" });
const title = async (page: import("@playwright/test").Page) => (await float(page).locator("span.truncate").first().innerText()).trim();
const bars = (page: import("@playwright/test").Page) =>
  float(page)
    .locator(".nook-bar-i")
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).style.height).join("|"));

test.describe("generated music", () => {
  test("plays with live bars, keeps a song's name, next / previous / style / pause / close", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press("m");
    const panel = page.locator(".nook-panel");
    await panel.getByRole("button", { name: "播放" }).click();
    await page.keyboard.press("m");
    await expect(float(page)).toBeVisible({ timeout: 10_000 });

    // the bars can be seen …
    const h = await float(page)
      .locator(".nook-bars")
      .evaluate((e) => e.getBoundingClientRect().height);
    expect(h).toBeGreaterThan(8);
    // … and follow the sound: their heights change from frame to frame
    const samples = new Set<string>();
    for (let i = 0; i < 8; i++) {
      samples.add(await bars(page));
      await page.waitForTimeout(150); // time under test: the bars move from frame to frame
    }
    expect(samples.size).toBeGreaterThan(2);

    // one song keeps its name (it used to change with every chord progression)
    const first = await title(page);
    await page.waitForTimeout(12_000); // time under test: the name must survive a stretch of the song
    expect(await title(page)).toBe(first);

    // next lands on the next downbeat with a new song
    await float(page).getByRole("button", { name: "下一首" }).click();
    await expect.poll(() => title(page), { timeout: 8_000 }).not.toBe(first);
    const second = await title(page);

    // previous goes back to the song before
    await page.keyboard.press("m");
    await panel.getByRole("button", { name: "上一首" }).click();
    await expect.poll(() => title(page), { timeout: 8_000 }).toBe(first);

    // a style starts a song in that style
    await panel.getByRole("radio", { name: "8-bit" }).click();
    await expect.poll(async () => (await float(page).locator("span.truncate").nth(1).innerText()).includes("8-bit"), { timeout: 10_000 }).toBe(true);
    await page.keyboard.press("m");
    void second;

    // pause: the bars come to rest
    await float(page).getByRole("button", { name: "暫停" }).click();
    let last = await bars(page);
    await expect
      .poll(
        async () => {
          const now = await bars(page);
          const same = now === last;
          last = now;
          return same;
        },
        { intervals: [150] },
      )
      .toBe(true);
    const resting = last;
    await page.waitForTimeout(400); // time under test: once at rest they stay at rest
    expect(await bars(page)).toBe(resting);

    // close: the player goes and the music stays paused
    await float(page).getByRole("button", { name: "關閉" }).click();
    await expect(float(page)).toHaveCount(0);
    const playing = await page.evaluate(() => navigator.mediaSession.playbackState);
    expect(playing).not.toBe("playing");
  });
});
