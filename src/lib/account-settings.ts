"use client";

import { useEffect } from "react";

export interface AccountSettings {
  spotifyClientId?: string;
}

let signedIn = false;

/** Save a setting to the account (no-op when signed out). */
export function pushAccountSetting(patch: { [K in keyof AccountSettings]?: AccountSettings[K] | null }) {
  if (!signedIn) return;
  void fetch("/api/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }).catch(() => {});
}

/**
 * On sign-in: settings the account has fill in what this device lacks, and
 * what this device has (and the account doesn't) goes up. Spotify's Client ID
 * follows you; Spotify's sign-in itself stays per device (its tokens never leave it).
 */
export function useAccountSettings(userId: string | null | undefined) {
  useEffect(() => {
    signedIn = !!userId;
    if (!userId) return;
    let alive = true;
    void (async () => {
      const r = await fetch("/api/settings").catch(() => null);
      if (!alive || !r?.ok) return;
      const remote = (await r.json()) as AccountSettings;
      const { spotifyClientId, adoptClientId } = await import("@/features/music/spotify-auth");
      const local = spotifyClientId();
      if (remote.spotifyClientId && !local) adoptClientId(remote.spotifyClientId);
      else if (!remote.spotifyClientId && local && !process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID) pushAccountSetting({ spotifyClientId: local });
    })();
    return () => {
      alive = false;
    };
  }, [userId]);
}
