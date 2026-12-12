"use client";

import { create } from "zustand";
import { clearCache, readCache, writeCache } from "../cache";

/**
 * Who is signed in, without loading the Better Auth client (≈200 KB) on every
 * visit: one GET to the session endpoint. The full client loads only in the
 * account pane, where people sign in or out.
 *
 * The last answer is remembered, so the room opens already knowing who you are
 * (no "signed out" flash); signing out or switching accounts drops every cached
 * value of the previous account.
 */
export interface SessionUser {
  id: string;
  name?: string | null;
  email?: string | null;
  /** the provider's profile picture (Google…) */
  image?: string | null;
}

const remembered = typeof window === "undefined" ? undefined : readCache<SessionUser | null>("session");

function settle(user: SessionUser | null) {
  const before = readCache<SessionUser | null>("session");
  if ((before?.id ?? null) !== (user?.id ?? null)) {
    clearCache();
    // stores holding the previous account's data in memory drop it too
    window.dispatchEvent(new Event("nook:account-changed"));
  }
  writeCache("session", user);
}

export const useSessionUser = create<{ user: SessionUser | null; loaded: boolean; refresh: () => Promise<void> }>()((set) => ({
  user: remembered ?? null,
  loaded: remembered !== undefined,
  refresh: async () => {
    try {
      const r = await fetch("/api/auth/get-session", { credentials: "include" });
      // a server error is not "signed out": keep what we knew
      if (!r.ok && r.status >= 500) return set({ loaded: true });
      const j = r.ok ? ((await r.json()) as { user?: SessionUser } | null) : null;
      const user = j?.user ? { id: j.user.id, name: j.user.name, email: j.user.email, image: j.user.image } : null;
      settle(user);
      set({ user, loaded: true });
    } catch {
      // offline: keep the remembered account
      set({ loaded: true });
    }
  },
}));
