import { expect, test, type Page } from "@playwright/test";
import { openRoom, settled } from "./helpers";

/*
 * The site's Content-Security-Policy (next.config.ts) must not get in the way of anything the app does:
 * no securitypolicyviolation event and no "Refused to ..." message while the room loads, the companion opens,
 * a YouTube station is chosen and a Spotify embed is shown. Works the same with the policy enforced or report-only.
 */

async function watch(page: Page) {
  const seen: string[] = [];
  const requested: string[] = [];
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __csp: string[] }).__csp ??= [];
      (window as unknown as { __csp: string[] }).__csp.push(`${e.effectiveDirective} blocked ${e.blockedURI || "inline"} (${e.sourceFile || "page"})`);
    });
  });
  // the browser's own reports (the app's "[nook] …" lines may mention the policy when they handle a block)
  page.on("console", (m) => !m.text().startsWith("[nook]") && /content security policy|refused to (load|connect|frame|execute|apply)/i.test(m.text()) && seen.push(m.text()));
  page.on("request", (r) => requested.push(r.url()));
  const dom = () => page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []).catch(() => [] as string[]);
  return { violations: async () => [...seen, ...(await dom())], requested };
}

test("the room loads without a policy violation, and the response carries the policy", { tag: "@smoke" }, async ({ page }) => {
  const w = await watch(page);
  const res = await page.goto("/");
  const h = res!.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["content-security-policy"] ?? h["content-security-policy-report-only"]).toContain("frame-ancestors 'none'");
  await openRoom(page);
  expect(await w.violations()).toEqual([]);
});

test("the companion opens without a violation", async ({ page }) => {
  const w = await watch(page);
  await openRoom(page);
  await page.keyboard.press("a");
  await expect(page.locator("#nook-companion")).toBeVisible({ timeout: 20_000 });
  await settled(page);
  await page.waitForLoadState("networkidle"); // whatever the sheet pulls in has arrived
  expect(await w.violations()).toEqual([]);
});

test("a YouTube station loads its player without a violation", async ({ page }) => {
  const w = await watch(page);
  await page.addInitScript(() => localStorage.setItem("nook-music", JSON.stringify({ state: { source: "youtube", volume: 0.5 }, version: 0 })));
  await openRoom(page);
  await page.keyboard.press("m");
  const panel = page.locator("#nook-panel");
  await expect(panel).toBeVisible();
  // pressing play starts the provider's player (script from www.youtube.com, then its iframe)
  await panel.getByRole("button", { name: /lofi hip hop radio/ }).click({ timeout: 10_000 });
  await expect.poll(() => w.requested.some((u) => u.startsWith("https://www.youtube.com/")), { timeout: 20_000 }).toBe(true);
  // the player's iframe has loaded: our page's policy has had its say on the script and the frame (a
  // live player never goes network-idle, so waiting for that hung on CI)
  const frame = await page.locator('iframe[src*="youtube.com/embed"], iframe[src*="youtube-nocookie.com/embed"]').first().elementHandle({ timeout: 20_000 });
  await (await frame!.contentFrame())!.waitForLoadState("load");
  expect(await w.violations()).toEqual([]);
});

test("a Spotify embed loads without a violation", async ({ page }) => {
  const w = await watch(page);
  await page.addInitScript(() =>
    localStorage.setItem("nook-music", JSON.stringify({ state: { source: "spotify", spotifyUrl: "https://open.spotify.com/playlist/37i9dQZF1DX8Uebhn9wzrS", volume: 0.5 }, version: 0 })),
  );
  await openRoom(page);
  await page.keyboard.press("m");
  await expect(page.locator("#nook-panel")).toBeVisible();
  // Spotify's controller script runs every module through eval() (a development build of theirs): the policy blocks it,
  // and the player falls back on Spotify's own embed, which plays inside its frame. That one report is expected.
  await expect(page.locator('iframe[src^="https://open.spotify.com/embed/"]')).toBeAttached({ timeout: 15_000 });
  const ours = (await w.violations()).filter((v) => !/spotifycdn\.com|open\.spotify\.com/.test(v));
  expect(ours).toEqual([]);
  // the embed was really asked for (a blocked one never leaves the browser)
  expect(w.requested.some((u) => u.startsWith("https://open.spotify.com/"))).toBe(true);
});
