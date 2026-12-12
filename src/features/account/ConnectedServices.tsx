"use client";

import { useEffect, useState } from "react";
import { Button, Input, Label, toast } from "@yuhuanowo/yunui";
import { ConnectedAccountRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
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

const SpotifyMark = ({ className = "size-5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="#1DB954" aria-hidden>
    <path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm5.5 17.3a.75.75 0 0 1-1 .25c-2.8-1.7-6.4-2.1-10.6-1.2a.75.75 0 1 1-.33-1.46c4.6-1 8.6-.6 11.7 1.4.36.2.47.67.25 1.02Zm1.47-3.27a.94.94 0 0 1-1.29.31c-3.2-2-8.1-2.55-11.9-1.4a.94.94 0 0 1-.54-1.8c4.3-1.3 9.7-.67 13.4 1.6.44.27.58.85.31 1.29Zm.13-3.4C15.3 8.4 8.9 8.2 5.2 9.3a1.13 1.13 0 1 1-.66-2.16c4.3-1.3 11.3-1.05 15.7 1.6a1.13 1.13 0 0 1-1.15 1.94Z" />
  </svg>
);

const AppleMark = () => (
  <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
    <path d="M16.37 12.6c-.02-2.3 1.88-3.4 1.97-3.46-1.07-1.57-2.74-1.78-3.33-1.8-1.42-.15-2.77.83-3.49.83-.72 0-1.83-.81-3.01-.79-1.55.02-2.98.9-3.78 2.29-1.61 2.8-.41 6.94 1.16 9.21.77 1.11 1.68 2.36 2.88 2.31 1.16-.05 1.6-.75 3-.75s1.79.75 3.01.72c1.25-.02 2.04-1.13 2.8-2.25.88-1.29 1.24-2.54 1.26-2.6-.03-.01-2.42-.93-2.47-3.71ZM14.1 5.86c.64-.78 1.07-1.85.95-2.92-.92.04-2.03.61-2.69 1.38-.59.68-1.11 1.77-.97 2.82 1.03.08 2.07-.52 2.71-1.28Z" />
  </svg>
);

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
        <ConnectedAccountRow className={ROW} icon={<AppleMark />} name="Apple Music" detail="貼連結用官方播放器播；在 Nook 裡直接控制要 Apple 開發者帳號" />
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
          icon={<SpotifyMark />}
          badge={<SpotifyMark className="size-3" />}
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
        <span className="grid size-9 place-items-center rounded-full bg-muted ring-2 ring-border">
          <SpotifyMark />
        </span>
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
