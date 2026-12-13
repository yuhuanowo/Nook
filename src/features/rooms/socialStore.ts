"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";
import { useRoomUi } from "@/features/room/store";
import type { SocialState } from "@/lib/social/types";
import { readCache, writeCache } from "@/lib/cache";

type Action = Record<string, unknown> & { action: string };
const tz = () => -new Date().getTimezoneOffset();

export const useSocial = create<{
  data: SocialState | null;
  loading: boolean;
  load: () => Promise<void>;
  act: (a: Action) => Promise<boolean>;
}>()((set) => ({
  // last time's friends and groups at once (no "載入中…" every time the panel opens)
  data: typeof window === "undefined" ? null : (readCache<SocialState>("social") ?? null),
  loading: false,
  load: async () => {
    set({ loading: true });
    try {
      const r = await fetch(`/api/social?tz=${tz()}`);
      if (r.ok) {
        const data = (await r.json()) as SocialState;
        writeCache("social", data);
        set({ data });
      }
    } finally {
      set({ loading: false });
    }
  },
  act: async (a) => {
    const r = await fetch(`/api/social?tz=${tz()}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
    const j = (await r.json().catch(() => ({}))) as SocialState & { message?: string };
    if (!r.ok) {
      toast.error(j.message ?? tr("social")("noSomething"));
      return false;
    }
    writeCache("social", j);
    set({ data: j });
    return true;
  },
}));

if (typeof window !== "undefined") window.addEventListener("nook:account-changed", () => useSocial.setState({ data: null }));

/**
 * Keep friends and groups fresh while signed in: a friend request or a new group
 * member shows up within half a minute, when you come back to the tab, and the
 * moment the 一起讀 panel opens — not only after reopening the friends tab.
 */
export function useSocialRefresh(userId: string | null | undefined) {
  const panel = useRoomUi((s) => s.panel);
  useEffect(() => {
    if (!userId) return;
    const load = () => void useSocial.getState().load();
    load();
    const id = window.setInterval(() => document.visibilityState === "visible" && load(), 30_000);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [userId]);
  useEffect(() => {
    if (userId && panel === "together") void useSocial.getState().load();
  }, [panel, userId]);
}
