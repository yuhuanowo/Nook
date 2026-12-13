"use client";

import { useEffect, useState } from "react";
import { Button, Input, toast } from "@yuhuanowo/yunui";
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
import { useTranslations } from "next-intl";
import { useIsAdmin } from "./useIsAdmin";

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
  const t = useTranslations("services");
  return (
    <SettingsGroup title={t("connected")} footer={t("connectedFooter")}>
      <div className="divide-y divide-border">
        <SpotifyService />
        <ConnectedAccountRow className={ROW} icon={BRAND_ICONS.appleMusic.mark} name="Apple Music" detail={t("appleMusic")} />
      </div>
    </SettingsGroup>
  );
}

function SpotifyService() {
  const t = useTranslations("services");
  const admin = useIsAdmin();
  const signedIn = useSpotifyAuth((x) => x.signedIn);
  // the site's own Spotify app comes from the server at run time
  useSpotifyAuth((x) => x.site);
  useEffect(loadSiteClientId, []);
  // your Spotify name and picture, remembered (no "讀取中…" every time the page opens)
  const { value: profile } = useCached<Profile>(signedIn ? "spotify.me" : null, () => spotifyApi("/me").then((r) => (r.ok ? (r.json() as Promise<Profile>) : undefined)));
  const plan = useSpotifyPlan();
  const [, bump] = useState(0);

  const login = () => void startSpotifyLogin(location.pathname).catch((e: Error) => toast.error(t("spotifyFailed"), e.message));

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
          detail={premium === true ? t("premium") : premium === false ? t("free") : t("linkedSpotify")}
          onUnlink={() => {
            disconnectSpotify();
            spotifySignOut();
            clearCache("spotify.");
            toast.success(t("spotifyUnlinked"));
          }}
          unlinkLabel={t("unlink")}
        />
        {missing.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-2.5 text-xs text-muted-foreground">
            <span>{t("reauth")}</span>
            <Button size="sm" variant="secondary" onClick={login}>
              {t("reauthButton")}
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
          <p className="text-xs text-muted-foreground">{source || admin ? t("notLinked") : t("notSetUp")}</p>
        </div>
        {source && (
          <Button size="sm" variant="primary" onClick={login} disabled={!place.ok && !("hop" in place && place.hop)}>
            {t("link")}
          </Button>
        )}
      </div>
      {!place.ok && !("hop" in place && place.hop) && <p className="mt-2 text-xs leading-relaxed text-warning">{place.why}</p>}
      {/* the Spotify app's setup steps are for whoever runs the site; a listener who already brought their own app keeps its row */}
      {source !== "site" && (admin || source) && <ClientIdForm onChange={() => bump((n) => n + 1)} />}
    </div>
  );
}

/** Only when this site has no Spotify app of its own: the listener brings their own (free) one. */
function ClientIdForm({ onChange }: { onChange: () => void }) {
  const t = useTranslations("services");
  const current = typeof window !== "undefined" ? spotifyClientId() : null;
  const [open, setOpen] = useState(!current);
  const [id, setId] = useState("");
  if (current && !open)
    return (
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
        <span>
          {t("yourApp")}
          <code className="text-foreground">
            {current.slice(0, 6)}…{current.slice(-4)}
          </code>
        </span>
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
            {t("change")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              clearOwnClientId();
              onChange();
            }}
          >
            {t("remove")}
          </Button>
        </span>
      </div>
    );
  return (
    <form
      className="mt-3 space-y-2 border-t border-border pt-3 text-xs text-muted-foreground"
      onSubmit={(e) => {
        e.preventDefault();
        if (!setOwnClientId(id)) return toast.error(t("badClientId"));
        toast.success(t("savedClientId"));
        setOpen(false);
        onChange();
      }}
    >
      <p className="leading-relaxed">
        {t("ownAppBefore")}
        <code className="mx-1 rounded bg-foreground/10 px-1 text-foreground select-all">
          {typeof window !== "undefined" ? redirectUri().replace("//localhost", "//127.0.0.1") : "/spotify-callback"}
        </code>
        {t("ownAppAfter")}
      </p>
      <div className="flex gap-2">
        <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Client ID" aria-label="Spotify Client ID" />
        <Button type="submit" variant="secondary" disabled={id.trim().length < 32}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
