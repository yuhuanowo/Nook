/**
 * Runs once when the server starts. In production it brings the database up to date, so a deploy
 * is just "deploy web": no separate migration service. (Dev keeps using `pnpm exec drizzle-kit migrate`.)
 * NOOK_AUTO_MIGRATE=0 turns it off.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // keep the last warnings / errors for the admin console (System)
  const { installLogBuffer } = await import("./lib/admin/log-buffer");
  installLogBuffer();
  if (process.env.NODE_ENV !== "production") return;
  // what is set up, by name only (never a value), so the logs answer "why is X off?"
  const has = (k: string) => (process.env[k] ? "yes" : "-");
  console.log(
    `[setup] companion: ${process.env.ANTHROPIC_API_KEY ? "ANTHROPIC_API_KEY set" : process.env.ANTHROPIC_AUTH_TOKEN ? "ANTHROPIC_AUTH_TOKEN set" : "no ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN"}${process.env.ANTHROPIC_BASE_URL ? " (via ANTHROPIC_BASE_URL)" : ""} | Google ${has("GOOGLE_CLIENT_ID")} | GitHub ${has("GITHUB_CLIENT_ID")} | Spotify ${Object.keys(process.env).some((k) => k.endsWith("SPOTIFY_CLIENT_ID") && process.env[k]) ? "yes" : "-"} | weather CWA ${has("CWA_API_KEY")}`,
  );
  if (process.env.NOOK_AUTO_MIGRATE !== "0") {
    const { runMigrations } = await import("./lib/db/migrate");
    const migrated = await runMigrations();
    if (migrated) {
      // once: accounts listed in NOOK_ADMIN_EMAILS before email verification was required keep their access (as the admin role)
      try {
        const { bootstrapAdmins } = await import("./lib/auth/admin-bootstrap");
        const promoted = await bootstrapAdmins();
        if (promoted.length) console.log(`[auth] gave the admin role to ${promoted.length} existing account(s) listed in NOOK_ADMIN_EMAILS`);
      } catch (e) {
        console.error("[auth] admin bootstrap failed:", e instanceof Error ? e.message : e);
      }
      // provider tokens saved before they were sealed at rest
      try {
        const { getAuth } = await import("./lib/auth/server");
        const { symmetricEncrypt } = await import("better-auth/crypto");
        const { sealPlainTokens } = await import("./lib/auth/unclaim");
        const key = (await getAuth().$context).secretConfig;
        const n = await sealPlainTokens((data) => symmetricEncrypt({ key, data }));
        if (n) console.log(`[auth] sealed the provider tokens of ${n} account(s)`);
      } catch (e) {
        console.error("[auth] sealing provider tokens failed:", e instanceof Error ? e.message : e);
      }
    }
  }
  // companion transcripts: Postgres is the source of truth, the copies on disk are scratch
  try {
    const { sweepAgentDisk } = await import("./lib/agent/disk");
    await sweepAgentDisk();
  } catch (e) {
    console.error("[agent] disk sweep failed:", e instanceof Error ? e.message : e);
  }
  // reminders the students turned on (每日回顧, 每週計畫檢查, 複習提醒): checked once a minute
  const { startScheduler } = await import("./lib/study/schedule");
  startScheduler();
}
