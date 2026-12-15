import { emailLoginEnabled } from "@/lib/auth/providers";
import { mailEnabled } from "@/lib/mail";
import { getServerDb } from "@/lib/db/server";
import { siteSettings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

/**
 * Site-wide switches edited in /admin → 網站設定. Environment variables are only the defaults;
 * once an admin saves a value it lives in the database and wins.
 */
const Announcement = z.object({ text: z.string().trim().min(1).max(200), tone: z.enum(["info", "warning", "success"]).default("info") });
export const SiteSettingsPatch = z
  .object({
    registrationOpen: z.boolean(),
    emailLogin: z.boolean(),
    emailSignUp: z.boolean(),
    announcement: Announcement.nullable(),
    maintenance: z.string().trim().max(300).nullable(),
    defaultSceneId: z.string().max(80).nullable(),
    defaultHomeWidgets: z.array(z.string().max(40)).max(12).nullable(),
  })
  .partial();
type SiteSettings = {
  registrationOpen: boolean;
  emailLogin: boolean;
  /** new accounts with an email and a password (signing in with one stays under emailLogin) */
  emailSignUp: boolean;
  announcement: z.infer<typeof Announcement> | null;
  maintenance: string | null;
  defaultSceneId: string | null;
  defaultHomeWidgets: string[] | null;
};

export function settingDefaults(): SiteSettings {
  return {
    registrationOpen: process.env.NOOK_REGISTRATION !== "0",
    emailLogin: emailLoginEnabled(),
    // without mail nobody confirms an address is theirs, so anyone could open an account on someone else's:
    // off unless the site can send mail, or NOOK_EMAIL_SIGNUP says otherwise
    emailSignUp: process.env.NOOK_EMAIL_SIGNUP === "1" ? true : process.env.NOOK_EMAIL_SIGNUP === "0" ? false : mailEnabled(),
    announcement: null,
    maintenance: null,
    defaultSceneId: null,
    defaultHomeWidgets: null,
  };
}

const g = globalThis as { __nookSiteSettings?: { at: number; value: SiteSettings } };
const TTL = 15_000;

/** Current settings (DB over env defaults), cached briefly; defaults when there's no database. */
export async function getSiteSettings(): Promise<SiteSettings> {
  const hit = g.__nookSiteSettings;
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = settingDefaults();
  if (process.env.DATABASE_URL) {
    try {
      const rows = await getServerDb().select().from(siteSettings);
      for (const r of rows) if (r.key in value) (value as Record<string, unknown>)[r.key] = r.value;
    } catch {
      /* table not there yet (first boot before migrations): defaults */
    }
  }
  g.__nookSiteSettings = { at: Date.now(), value };
  return value;
}

/** Save some settings; returns the whole set. */
export async function saveSiteSettings(patch: z.infer<typeof SiteSettingsPatch>, by: string): Promise<SiteSettings> {
  const db = getServerDb();
  const now = Date.now();
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    // null = "not set": the row goes and the env default (for these keys: nothing) applies again
    if (value === null) {
      await db.delete(siteSettings).where(eq(siteSettings.key, key));
      continue;
    }
    await db
      .insert(siteSettings)
      .values({ key, value: value as object, updatedAt: now, updatedBy: by })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: value as object, updatedAt: now, updatedBy: by } });
  }
  delete g.__nookSiteSettings;
  return getSiteSettings();
}
