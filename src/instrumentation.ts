/**
 * Runs once when the server starts. In production it brings the database up to date, so a deploy
 * is just "deploy web": no separate migration service. (Dev keeps using `pnpm exec drizzle-kit migrate`.)
 * NOOK_AUTO_MIGRATE=0 turns it off.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.NOOK_AUTO_MIGRATE === "0") return;
  const { runMigrations } = await import("./lib/db/migrate");
  await runMigrations();
}
