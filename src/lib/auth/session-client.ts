"use client";

import { create } from "zustand";

/**
 * Who is signed in, without loading the Better Auth client (≈200 KB) on every
 * visit: one GET to the session endpoint. The full client loads only in the
 * account pane, where people sign in or out.
 */
export interface SessionUser {
  id: string;
  name?: string | null;
  email?: string | null;
  /** the provider's profile picture (Google…) */
  image?: string | null;
}

export const useSessionUser = create<{ user: SessionUser | null; loaded: boolean; refresh: () => Promise<void> }>()((set) => ({
  user: null,
  loaded: false,
  refresh: async () => {
    try {
      const r = await fetch("/api/auth/get-session", { credentials: "include" });
      const j = r.ok ? ((await r.json()) as { user?: SessionUser } | null) : null;
      set({ user: j?.user ?? null, loaded: true });
    } catch {
      set({ user: null, loaded: true });
    }
  },
}));
