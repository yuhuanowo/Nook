"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "@yuhuanowo/yunui";

/** GET an admin endpoint; `reload` refetches. Errors are shown, the last data is kept. */
export function useAdmin<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 403 ? "沒有權限" : `讀取失敗（${r.status}）`);
      setData((await r.json()) as T);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    // after this render, not inside it
    let live = true;
    void Promise.resolve().then(() => {
      if (live) void reload();
    });
    return () => {
      live = false;
    };
  }, [reload]);
  return { data, error, loading, reload };
}

/** POST / PATCH an admin action; toasts the outcome; resolves true when it worked. */
export async function act(url: string, body: unknown, ok: string, method: "POST" | "PATCH" = "POST"): Promise<boolean> {
  try {
    const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!r.ok || j.ok === false) {
      toast.error("沒有成功", j.error && j.error !== "bad-request" ? j.error : `（${r.status}）`);
      return false;
    }
    toast.success(ok);
    return true;
  } catch (e) {
    toast.error("沒有成功", e instanceof Error ? e.message : String(e));
    return false;
  }
}

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
export const fmtUsd = (n: number) => `US$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`;
export const fmtDate = (v: string | number | Date | null | undefined) =>
  v == null ? "—" : new Date(v).toLocaleString("zh-TW", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
export function ago(v: string | number | Date | null | undefined) {
  if (v == null) return "—";
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return "剛剛";
  if (s < 3600) return `${Math.round(s / 60)} 分鐘前`;
  if (s < 86_400) return `${Math.round(s / 3600)} 小時前`;
  return `${Math.round(s / 86_400)} 天前`;
}
export const PROVIDER_NAMES: Record<string, string> = { credential: "Email", google: "Google", github: "GitHub", discord: "Discord", oidc: "OIDC" };
