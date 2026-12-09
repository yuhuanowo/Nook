import { expect, test, type Page } from "@playwright/test";
import { openRoom } from "./helpers";

const ALL =
  "streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state user-library-read user-library-modify playlist-read-private playlist-read-collaborative user-read-recently-played";

/** signed in to Spotify with a fake token; the Web API answers from fixtures, the SDK never loads */
async function fakeSpotify(page: Page) {
  await page.addInitScript((scope) => {
    if (sessionStorage.getItem("spotify-seeded")) return;
    sessionStorage.setItem("spotify-seeded", "1");
    localStorage.setItem("nook.spotify.tokens", JSON.stringify({ access: "x", refresh: "y", expires: Date.now() + 3_600_000, clientId: "0123456789abcdef0123456789abcdef", scope }));
  }, ALL);
  await page.route("https://sdk.scdn.co/**", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.route("https://api.spotify.com/v1/**", (r) => {
    const u = new URL(r.request().url());
    const json = (b: unknown) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/v1/me/tracks") return json({ total: 128, items: [] });
    if (u.pathname === "/v1/me/playlists")
      return json({
        items: [
          { id: "pl1", name: "讀書用 lofi", images: [], owner: { display_name: "我" }, tracks: { total: 42 } },
          null,
          { id: "pl2", name: "期末衝刺", images: [], owner: { display_name: "我" }, items: { total: 9 } },
        ],
      });
    if (u.pathname === "/v1/me/player/recently-played")
      return json({ items: [{ track: { id: "t1", name: "Snowfall", artists: [{ name: "øneheart" }], album: { images: [] } }, context: { type: "playlist", uri: "spotify:playlist:pl1" } }] });
    if (u.pathname === "/v1/search")
      return json({ tracks: { items: [{ id: "t9", name: "Coffee", artists: [{ name: "beabadoobee" }], album: { images: [] } }] }, albums: { items: [] }, playlists: { items: [null] } });
    return r.fulfill({ status: 204, body: "" });
  });
}

test.describe("Spotify in the music panel", () => {
  test("your Liked Songs, playlists, what you played lately, and search; a press plays it", async ({ page }) => {
    await fakeSpotify(page);
    await openRoom(page);
    await page.keyboard.press("m");
    const panel = page.locator("#nook-panel");
    await panel.getByRole("button", { name: "Spotify", exact: true }).click();
    await expect(panel.getByText("喜歡的歌曲")).toBeVisible();
    await expect(panel.getByText("128 首")).toBeVisible();
    await expect(panel.getByText("讀書用 lofi")).toBeVisible();
    await expect(panel.getByText("期末衝刺")).toBeVisible();
    await expect(panel.getByText("Snowfall")).toBeVisible();
    if (process.env.SHOT) await panel.screenshot({ path: process.env.SHOT });
    await panel.getByRole("button", { name: /期末衝刺/ }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nook-music") ?? "{}").state?.spotifyUrl)).toBe("https://open.spotify.com/playlist/pl2");
    await panel.getByRole("button", { name: /喜歡的歌曲/ }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nook-music") ?? "{}").state?.spotifyUrl)).toBe("https://open.spotify.com/collection/tracks");
    await panel.getByRole("textbox", { name: "搜尋 Spotify" }).fill("coffee");
    await expect(panel.getByText("Coffee")).toBeVisible();
  });

  test("the music panel opens on the tab you were last on", async ({ page }) => {
    await fakeSpotify(page);
    await openRoom(page);
    await page.keyboard.press("m");
    const panel = page.locator("#nook-panel");
    await panel.getByRole("button", { name: "電台", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("m");
    await expect(panel.getByRole("button", { name: "電台", exact: true })).toHaveAttribute("aria-pressed", "true");
  });
});
