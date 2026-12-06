"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { toast } from "@yuhuanowo/yunui";
import { useRoomUi } from "@/features/room/store";
import type { SocialState } from "@/lib/social/types";

type Action = Record<string, unknown> & { action: string };
const tz = () => -new Date().getTimezoneOffset();

export const useSocial = create<{
  data: SocialState | null;
  loading: boolean;
  load: () => Promise<void>;
  act: (a: Action) => Promise<boolean>;
}>()((set) => ({
  data: null,
  loading: false,
  load: async () => {
    set({ loading: true });
    try {
      const r = await fetch(`/api/social?tz=${tz()}`);
      if (r.ok) set({ data: (await r.json()) as SocialState });
    } finally {
      set({ loading: false });
    }
  },
  act: async (a) => {
    const r = await fetch(`/api/social?tz=${tz()}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
    const j = (await r.json().catch(() => ({}))) as SocialState & { message?: string };
    if (!r.ok) {
      toast.error(j.message ?? "沒有成功，請再試一次。");
      return false;
    }
    set({ data: j });
    return true;
  },
}));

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
