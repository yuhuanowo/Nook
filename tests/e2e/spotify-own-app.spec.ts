import { expect, test, type Page } from "./fixtures";
import { openRoom } from "./helpers";

/*
 * Spotify's apps in development mode let in only the people their owner adds (25 at most), so anyone can bring
 * their own app: the steps, the redirect address and a prompt for their own AI are in Settings → 帳號.
 */
const OWN = "0123456789abcdef0123456789abcdef";
const SITE = "f".repeat(32);

async function account(page: Page) {
  await page.keyboard.press(",");
  const d = page.getByRole("dialog");
  await d.getByText("帳號", { exact: true }).first().click();
  return d;
}

test("no site app: the steps are there, a bad ID is refused, your own is kept", async ({ page }) => {
  await page.route("**/api/site-config", (r) => r.fulfill({ json: { spotifyClientId: null } }));
  await openRoom(page);
  await page.evaluate(() => localStorage.removeItem("nook.spotify.site-client"));
  const d = await account(page);
  const guide = d.getByRole("form", { name: "用你自己的 Spotify App" });
  await expect(guide).toContainText("Create app");
  await expect(guide).toContainText("/spotify-callback");
  await expect(guide.getByRole("button", { name: "複製一段話去問你的 AI" })).toBeVisible();
  await guide.getByLabel("Spotify Client ID").fill("x".repeat(32));
  await guide.getByRole("button", { name: "儲存" }).click();
  await expect(page.getByText("Client ID 是 32 個英數字")).toBeVisible();
  await guide.getByLabel("Spotify Client ID").fill(OWN);
  await guide.getByRole("button", { name: "儲存" }).click();
  await expect(d.getByText(/你的 Spotify App/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("nook.spotify.clientId"))).toBe(OWN);
  await expect(d.getByRole("button", { name: "連結" })).toBeVisible();
});

test("a site app: linking needs nothing more, and your own app is one tap away", async ({ page }) => {
  await page.route("**/api/site-config", (r) => r.fulfill({ json: { spotifyClientId: SITE } }));
  await openRoom(page);
  const d = await account(page);
  await expect(d.getByRole("button", { name: "連結" })).toBeVisible();
  await expect(d.getByText(/只讓站長加進名單的人登入/)).toBeVisible();
  await expect(d.getByRole("form", { name: "用你自己的 Spotify App" })).toHaveCount(0);
  await d.getByRole("button", { name: "用我自己的 App" }).click();
  await expect(d.getByRole("form", { name: "用你自己的 Spotify App" })).toBeVisible();
});

test("signed in through the site's app but not on its list: says so, and offers your own", async ({ page }) => {
  await page.route("**/api/site-config", (r) => r.fulfill({ json: { spotifyClientId: SITE } }));
  await page.route("https://api.spotify.com/v1/me**", (r) => r.fulfill({ status: 403, body: "Check settings on developer.spotify.com/dashboard, the user may not be registered." }));
  await page.addInitScript((site) => {
    localStorage.setItem("nook.spotify.tokens", JSON.stringify({ access: "a", refresh: "r", expires: Date.now() + 3_600_000, clientId: site, scope: "streaming" }));
  }, SITE);
  await openRoom(page);
  const d = await account(page);
  await expect(d.getByText(/沒有把你加進名單/)).toBeVisible();
  await expect(d.getByRole("form", { name: "用你自己的 Spotify App" })).toBeVisible();
});
