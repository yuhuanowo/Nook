import { eq } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { siteSettings } from "@/lib/db/schema";

/*
 * The companion's site-wide settings, changed by an admin in /admin (CompanionAdmin). The env
 * vars are only the first defaults. Read synchronously from a cache that refreshes every 30 s.
 */

export interface CompanionSite {
  /** model ids open to everyone on Nook's key; null = every chat model the gateway lists */
  models: string[] | null;
  defaultModel: string;
  /** null = picked from the list (lite / haiku / mini / flash) */
  fastModel: string | null;
  dailyTurns: number;
  dailyUsd: number;
}

export const envDefaults = (): CompanionSite => ({
  models: null,
  defaultModel: process.env.NOOK_AGENT_MODEL?.trim() || "claude-sonnet-5-5",
  fastModel: process.env.NOOK_AGENT_FAST_MODEL?.trim() || null,
  dailyTurns: Number(process.env.NOOK_AGENT_DAILY_LIMIT || 40),
  dailyUsd: Number(process.env.NOOK_AGENT_DAILY_USD || 0.5),
});

type Cache = { at: number; value: CompanionSite; pending?: Promise<CompanionSite> };
const g = globalThis as { __nookSite?: Cache };

/** The current settings without waiting (env defaults until the first load). */
export function site(): CompanionSite {
  const c = g.__nookSite;
  if (!c || Date.now() - c.at > 30_000) void loadSite();
  return c?.value ?? envDefaults();
}

export async function loadSite(force = false): Promise<CompanionSite> {
  const c = g.__nookSite;
  if (!force && c && Date.now() - c.at < 30_000) return c.value;
  if (c?.pending && !force) return c.pending;
  const pending = (async () => {
    let value = envDefaults();
    if (process.env.DATABASE_URL) {
      try {
        const [row] = await getServerDb().select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, "companion"));
        if (row) value = { ...value, ...(row.value as Partial<CompanionSite>) };
      } catch {
        /* no table yet */
      }
    }
    g.__nookSite = { at: Date.now(), value };
    return value;
  })();
  g.__nookSite = { at: c?.at ?? 0, value: c?.value ?? envDefaults(), pending };
  return pending;
}

export async function saveSite(patch: Partial<CompanionSite>, by: string): Promise<CompanionSite> {
  const cur = await loadSite(true);
  const next: CompanionSite = { ...cur, ...patch };
  const db = getServerDb();
  await db
    .insert(siteSettings)
    .values({ key: "companion", value: next as unknown as Record<string, unknown>, updatedAt: Date.now(), updatedBy: by })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value: next as unknown as Record<string, unknown>, updatedAt: Date.now(), updatedBy: by } });
  return loadSite(true);
}
