import { defineConfig, devices } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * End-to-end tests: drive the real app in a browser. `pnpm test:e2e` starts the
 * dev server if one isn't already running on :3000 (it needs DATABASE_URL for the
 * account tests; those skip themselves without it).
 *
 * Uses the installed Playwright Chromium; if the exact revision isn't downloaded,
 * falls back to the newest Chrome for Testing in the Playwright cache.
 */
function chrome(): string | undefined {
  if (process.env.PW_CHROMIUM) return process.env.PW_CHROMIUM;
  const cache = join(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const d of dirs) {
    const p = join(cache, d, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
    if (existsSync(p)) return p;
  }
  return undefined;
}

const launchOptions = { executablePath: chrome(), args: ["--autoplay-policy=no-user-gesture-required"] };

// another checkout (a worktree) can run its own dev server: PLAYWRIGHT_BASE_URL=http://localhost:3001
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

const CI = !!process.env.CI;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  // one at a time: suites share a scripted model on one port, and the dev server and a browser are heavy
  // (CI splits the run into shards instead)
  workers: 1,
  // on CI: one retry, so a single flaky step is reported as flaky rather than failing the run
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  // the room guesses its language from the browser: the suites speak Chinese unless a test switches (i18n-en.spec.ts)
  // and they live in Taipei time, whatever the machine's zone (CI runs in UTC); other zones are unit-tested (derive.test.ts)
  use: { baseURL: BASE, locale: "zh-TW", timezoneId: "Asia/Taipei", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 }, launchOptions }, grepInvert: /@phone/ },
    { name: "phone", use: { ...devices["iPhone 13"], locale: "zh-TW", timezoneId: "Asia/Taipei", browserName: "chromium", launchOptions }, grep: /@phone/ },
  ],
  // the dev server, here and on CI (PW_SERVER can point elsewhere)
  webServer: { command: process.env.PW_SERVER ?? "pnpm dev", url: BASE, reuseExistingServer: !CI, timeout: 180_000 },
});
