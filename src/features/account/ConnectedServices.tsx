"use client";

import { useEffect, useState } from "react";
import { Button, Input, Label, toast } from "@yuhuanowo/yunui";
import { BRAND_ICONS, BrandTile, ConnectedAccountRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import {
  clearOwnClientId,
  redirectUri,
  setOwnClientId,
  spotifyApi,
  spotifyClientId,
  spotifyClientIdSource,
  spotifyLoginPlace,
  spotifyMissingScopes,
  spotifySignOut,
  startSpotifyLogin,
  useSpotifyAuth,
  loadSiteClientId,
} from "@/features/music/spotify-auth";
import { disconnectSpotify, useSpotifySdk } from "@/features/music/spotify-sdk";
import { clearCache, useCacheValue, useCached } from "@/lib/cache";

interface Profile {
  display_name?: string;
  product?: string;
  images?: { url: string }[];
}

/**
 * Music services linked to this browser. Not part of the Nook account: Spotify
 * tokens stay on this device (Spotify's PKCE flow, no secret on our server),
 * so this works signed in or not.
 */
/**
 * Premium or not, as playback found out (remembered): true once the Web Playback SDK
 * connected, false once Spotify said the account isn't Premium, undefined before either.
 */
function useSpotifyPlan(): boolean | undefined {
  const status = useSpotifySdk((s) => s.status);
  const known = useCacheValue<boolean>("spotify.premium");
  return status === "ready" ? true : status === "premium-required" ? false : known;
}

/** a ConnectedAccountRow sitting inside a SettingsGroup: a row, not a card of its own */
const ROW = "rounded-none border-0 bg-transparent px-0";

export function ConnectedServices() {
  return (
    <SettingsGroup title="連結的服務" footer="只存在這台裝置，不會上傳到 Nook。">
      <div className="divide-y divide-border">
        <SpotifyService />
        <ConnectedAccountRow className={ROW} icon={BRAND_ICONS.appleMusic.mark} name="Apple Music" detail="貼連結用官方播放器播；在 Nook 裡直接控制要 Apple 開發者帳號" />
      </div>
    </SettingsGroup>
  );
}

function SpotifyService() {
  const signedIn = useSpotifyAuth((x) => x.signedIn);
  // the site's own Spotify app comes from the server at run time
  useSpotifyAuth((x) => x.site);
  useEffect(loadSiteClientId, []);
  // your Spotify name and picture, remembered (no "讀取中…" every time the page opens)
  const { value: profile } = useCached<Profile>(signedIn ? "spotify.me" : null, () => spotifyApi("/me").then((r) => (r.ok ? (r.json() as Promise<Profile>) : undefined)));
  const plan = useSpotifyPlan();
  const [, bump] = useState(0);

  const login = () => void startSpotifyLogin(location.pathname).catch((e: Error) => toast.error("沒辦法連結 Spotify", e.message));

  if (signedIn) {
    const missing = spotifyMissingScopes();
    // Spotify stopped telling apps in development mode which plan you have (Feb 2026: no
    // `product` on /me), so it is what playback itself said: the player connected (Premium)
    // or Spotify refused it (free); until one happened, say nothing about the plan
    const premium = profile?.product ? profile.product === "premium" : plan;
    return (
      <div className="space-y-2 py-1">
        <ConnectedAccountRow
          className={ROW}
          icon={BRAND_ICONS.spotify.mark}
          badge={BRAND_ICONS.spotify.mark}
          avatarUrl={profile?.images?.[0]?.url}
          name={profile?.display_name ?? "Spotify"}
          subname="Spotify"
          detail={
            premium === true
              ? "Premium：在 Nook 裡完整播放"
              : premium === false
                ? "免費版：Spotify 只允許 Premium 完整播放，這裡會是 30 秒試聽"
                : "已連結：Premium 可以在 Nook 裡完整播放、調音量、按讚"
          }
          onUnlink={() => {
            disconnectSpotify();
            spotifySignOut();
            clearCache("spotify.");
            toast.success("已中斷 Spotify 連結");
          }}
          unlinkLabel="中斷連結"
        />
        {missing.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-2.5 text-xs text-muted-foreground">
            <span>Nook 多了新功能（你的歌單、最近播放、♥），需要重新授權一次。</span>
            <Button size="sm" variant="secondary" onClick={login}>
              重新授權
            </Button>
          </div>
        )}
      </div>
    );
  }

  const source = typeof window !== "undefined" ? spotifyClientIdSource() : null;
  const place = typeof window !== "undefined" ? spotifyLoginPlace() : { ok: true as const };
  return (
    <div className="py-3">
      <div className="flex items-center gap-3">
        <BrandTile brand="spotify" size={36} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Spotify</p>
          <p className="text-xs text-muted-foreground">沒連結：只有 30 秒試聽。連結後（Premium）在 Nook 裡完整播放、調音量、按讚。</p>
        </div>
        {source && (
          <Button size="sm" variant="primary" onClick={login} disabled={!place.ok && !("hop" in place && place.hop)}>
            連結
          </Button>
        )}
      </div>
      {!place.ok && !("hop" in place && place.hop) && <p className="mt-2 text-xs leading-relaxed text-warning">{place.why}</p>}
      {source !== "site" && <ClientIdForm onChange={() => bump((n) => n + 1)} />}
    </div>
  );
}

/** Only when this site has no Spotify app of its own: the listener brings their own (free) one. */
function ClientIdForm({ onChange }: { onChange: () => void }) {
  const current = typeof window !== "undefined" ? spotifyClientId() : null;
  const [open, setOpen] = useState(!current);
  const [id, setId] = useState("");
  if (current && !open)
    return (
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
        <span>
          你的 Spotify App（跟著帳號同步）：
          <code className="text-foreground">
            {current.slice(0, 6)}…{current.slice(-4)}
          </code>
        </span>
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
            更換
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              clearOwnClientId();
              onChange();
            }}
          >
            移除
          </Button>
        </span>
      </div>
    );
  return (
    <form
      className="mt-3 space-y-2 border-t border-border pt-3 text-xs text-muted-foreground"
      onSubmit={(e) => {
        e.preventDefault();
        if (!setOwnClientId(id)) return toast.error("Client ID 是 32 個英數字");
        toast.success("已儲存 Client ID");
        setOpen(false);
        onChange();
      }}
    >
      <p className="leading-relaxed">
        這個網站還沒有自己的 Spotify App，先用你的：到 developer.spotify.com/dashboard 建一個（勾 Web API、Web Playback SDK），Redirect URI 填
        <code className="mx-1 rounded bg-foreground/10 px-1 text-foreground select-all">
          {typeof window !== "undefined" ? redirectUri().replace("//localhost", "//127.0.0.1") : "/spotify-callback"}
        </code>
        ，再把 Client ID 貼在這裡。
      </p>
      <div className="flex gap-2">
        <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Client ID" aria-label="Spotify Client ID" />
        <Button type="submit" variant="secondary" disabled={id.trim().length < 32}>
          儲存
        </Button>
      </div>
    </form>
  );
}
