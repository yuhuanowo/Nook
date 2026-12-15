import { eq } from "drizzle-orm";
import { guardedFetch } from "@/lib/net/guarded-fetch";
import { checkPublicUrl } from "@/lib/net/safe-url";
import { apiMessage, errorText } from "@/i18n/errors";
import type { Lang } from "@/i18n/lang";
import { seal } from "@/lib/calendar/secret";
import { getServerDb } from "@/lib/db/server";
import { userAiSettings } from "@/lib/db/schema";
import { anthropicHeaders, credsFor, forgetCreds, mask, ownCreds } from "./creds";
import { forgetModels, isChatModel, prettyModel } from "./models";
import { resetRoles } from "./roles";

/*
 * A student's own key (BYOK). The key is sealed (AES-256-GCM, key from BETTER_AUTH_SECRET,
 * purpose "nook-byok") and never leaves the server again: the page only sees ••••last4.
 * The base URL is a server the student typed, so it gets the same SSRF guard as CalDAV.
 */

export interface KeyState {
  has: boolean;
  base: string | null;
  masked: string;
  useOwn: boolean;
  status: "ok" | "failed" | null;
  error: string | null;
  checkedAt: number | null;
}

export async function keyState(userId: string): Promise<KeyState> {
  const [r] = await getServerDb().select().from(userAiSettings).where(eq(userAiSettings.userId, userId));
  return {
    has: !!r?.ownKey,
    base: r?.ownBase ?? null,
    masked: mask(r?.ownLast4),
    useOwn: !!r?.useOwn && !!r?.ownKey,
    status: r?.ownStatus ?? null,
    error: r?.ownError ?? null,
    checkedAt: r?.ownCheckedAt ?? null,
  };
}

/** Call their /v1/models: does the key work, and which chat models does it have? */
export async function testKey(base: string, key: string, lang: Lang = "zh-TW"): Promise<{ ok: true; models: { id: string; label: string }[] } | { ok: false; error: string }> {
  let url: string;
  try {
    url = await checkPublicUrl(base, "gateway");
  } catch (e) {
    return { ok: false, error: errorText(lang, e, "agent.byok.badUrl") };
  }
  try {
    const c = ownCreds("test", url, key);
    const r = await guardedFetch(
      `${c.base}/v1/models?limit=1000`,
      { headers: anthropicHeaders(c), signal: AbortSignal.timeout(10_000), redirect: "error" },
      { what: "gateway", maxBytes: 5 * 1024 * 1024 },
    );
    if (r.status === 401 || r.status === 403) return { ok: false, error: apiMessage(lang, "agent.byok.rejected") };
    if (r.status === 404) return { ok: false, error: apiMessage(lang, "agent.byok.noModels") };
    if (!r.ok) return { ok: false, error: apiMessage(lang, "agent.byok.gatewayStatus", { status: r.status }) };
    const j = (await r.json().catch(() => null)) as { data?: { id: string; display_name?: string }[] } | null;
    const models = (j?.data ?? []).map((m) => ({ id: m.id, label: m.display_name?.trim() || prettyModel(m.id) })).filter(isChatModel);
    if (!models.length) return { ok: false, error: apiMessage(lang, "agent.byok.noChat") };
    return { ok: true, models };
  } catch (e) {
    return { ok: false, error: apiMessage(lang, e instanceof Error && e.name === "TimeoutError" ? "agent.byok.timeout" : "agent.byok.unreachable") };
  }
}

async function forget(userId: string) {
  const before = await credsFor(userId);
  forgetCreds(userId);
  if (before.source === "own") {
    forgetModels(before.id);
    resetRoles(before.id);
  }
}

/** Save (and start using) a key, after it passed the test. A missing key keeps the saved one (base URL change). */
export async function saveKey(userId: string, base: string, key?: string | null, lang: Lang = "zh-TW"): Promise<{ ok: true; state: KeyState; models: number } | { ok: false; error: string }> {
  const db = getServerDb();
  let plain = key?.trim() || null;
  if (!plain) {
    const c = await credsFor(userId);
    const [r] = await db.select({ k: userAiSettings.ownKey }).from(userAiSettings).where(eq(userAiSettings.userId, userId));
    if (!r?.k) return { ok: false, error: apiMessage(lang, "agent.byok.needKey") };
    plain = c.source === "own" ? c.key : (await import("@/lib/calendar/secret")).open(r.k, "nook-byok");
  }
  const t = await testKey(base, plain, lang);
  const now = Date.now();
  if (!t.ok) {
    await db.update(userAiSettings).set({ ownStatus: "failed", ownError: t.error, ownCheckedAt: now, updatedAt: now }).where(eq(userAiSettings.userId, userId));
    return t;
  }
  const url = await checkPublicUrl(base, "gateway");
  const row = {
    ownKey: seal(plain, "nook-byok"),
    ownBase: url.replace(/\/+$/, ""),
    ownLast4: plain.slice(-4),
    useOwn: true,
    ownStatus: "ok" as const,
    ownError: null,
    ownCheckedAt: now,
    updatedAt: now,
  };
  await forget(userId);
  // a list or role check cached for this key earlier (maybe a failure) must not outlive a fresh test
  const fresh = ownCreds(userId, row.ownBase, plain);
  forgetModels(fresh.id);
  resetRoles(fresh.id);
  await db
    .insert(userAiSettings)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: userAiSettings.userId, set: row });
  forgetCreds(userId);
  return { ok: true, state: await keyState(userId), models: t.models.length };
}

export async function setUseOwn(userId: string, useOwn: boolean) {
  await forget(userId);
  if (useOwn) {
    // the key's cached list may be stale (or a failure from when it was off): look again
    const [r] = await getServerDb().select({ k: userAiSettings.ownKey, b: userAiSettings.ownBase }).from(userAiSettings).where(eq(userAiSettings.userId, userId));
    if (r?.k && r.b) {
      try {
        const id = ownCreds(userId, r.b, (await import("@/lib/calendar/secret")).open(r.k, "nook-byok")).id;
        forgetModels(id);
        resetRoles(id);
      } catch {}
    }
  }
  await getServerDb().update(userAiSettings).set({ useOwn, updatedAt: Date.now() }).where(eq(userAiSettings.userId, userId));
  forgetCreds(userId);
  return keyState(userId);
}

export async function removeKey(userId: string) {
  await forget(userId);
  await getServerDb()
    .update(userAiSettings)
    .set({ ownKey: null, ownBase: null, ownLast4: null, useOwn: false, ownStatus: null, ownError: null, ownCheckedAt: null, updatedAt: Date.now() })
    .where(eq(userAiSettings.userId, userId));
  forgetCreds(userId);
  return keyState(userId);
}
