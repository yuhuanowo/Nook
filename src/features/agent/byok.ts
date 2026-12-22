"use client";

import { writeCache } from "@/lib/cache";
import { tr } from "@/i18n/translator";

const offline = () => tr("companion")("key.offline");

/** Your own key, as the page may see it (the key itself never comes back: ••••last4). */
export interface KeyState {
  has: boolean;
  base: string | null;
  masked: string;
  useOwn: boolean;
  status: "ok" | "failed" | null;
  error: string | null;
  checkedAt: number | null;
}

export const KEY_CACHE = "account.companion-key.v1";

/** After a change: the panel re-reads its models and budget. */
const changed = (s?: KeyState) => {
  if (s) writeCache(KEY_CACHE, s);
  // the model roles and usage belong to whichever key is in use now
  writeCache("account.companion-roles.v1", undefined);
  window.dispatchEvent(new Event("nook:companion-turn"));
};

export async function loadKey(): Promise<KeyState | undefined> {
  const r = await fetch("/api/agent/byok");
  return r.ok ? r.json() : undefined;
}

export async function testKey(base: string, key: string): Promise<{ ok: boolean; count?: number; sample?: string[]; error?: string }> {
  const r = await fetch("/api/agent/byok/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ base, key }) }).catch(() => null);
  if (!r) return { ok: false, error: offline() };
  return r.json();
}

export async function saveKey(base: string, key: string): Promise<{ ok: boolean; error?: string; models?: number }> {
  const r = await fetch("/api/agent/byok", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ base, key }) }).catch(() => null);
  if (!r) return { ok: false, error: offline() };
  const j = await r.json();
  if (r.ok) changed(j.state);
  return r.ok ? { ok: true, models: j.models } : { ok: false, error: j.error };
}

export async function setUseOwn(useOwn: boolean) {
  const r = await fetch("/api/agent/byok", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ useOwn }) });
  if (r.ok) changed(await r.json());
}

export async function removeKey() {
  const r = await fetch("/api/agent/byok", { method: "DELETE" });
  if (r.ok) changed(await r.json());
}

/** "改用 Nook 提供的" after the student's key failed. */
export const switchToNookKey = () => setUseOwn(false);
