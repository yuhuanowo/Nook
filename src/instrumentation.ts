/**
 * Runs once when the server starts. In production it brings the database up to date, so a deploy
 * is just "deploy web": no separate migration service. (Dev keeps using `pnpm exec drizzle-kit migrate`.)
 * NOOK_AUTO_MIGRATE=0 turns it off.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // keep the last warnings / errors for /admin → 系統
  const { installLogBuffer } = await import("./lib/admin/log-buffer");
  installLogBuffer();
  if (process.env.NODE_ENV !== "production") return;
  // what's set up, by name only (never a value), so the logs answer "why is X off?"
  const has = (k: string) => (process.env[k] ? "✓" : "–");
  console.log(
    `[setup] 讀書夥伴 ${process.env.ANTHROPIC_API_KEY ? "✓ ANTHROPIC_API_KEY" : process.env.ANTHROPIC_AUTH_TOKEN ? "✓ ANTHROPIC_AUTH_TOKEN" : "✗ 沒有 ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN"}${process.env.ANTHROPIC_BASE_URL ? "（經 ANTHROPIC_BASE_URL）" : ""} · Google ${has("GOOGLE_CLIENT_ID")} · GitHub ${has("GITHUB_CLIENT_ID")} · Spotify ${Object.keys(process.env).some((k) => k.endsWith("SPOTIFY_CLIENT_ID") && process.env[k]) ? "✓" : "–"} · 天氣 CWA ${has("CWA_API_KEY")}`,
  );
  if (process.env.NOOK_AUTO_MIGRATE !== "0") {
    const { runMigrations } = await import("./lib/db/migrate");
    await runMigrations();
  }
  // reminders the students turned on (每日回顧, 每週計畫檢查, 複習提醒): checked once a minute
  const { startScheduler } = await import("./lib/study/schedule");
  startScheduler();
}
