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
  const signedIn = useSpotifyAuth((x) => x.signedIn);
  // the site's own Spotify app comes from the server at run time
  useSpotifyAuth((x) => x.site);
  useEffect(loadSiteClientId, []);
  // your Spotify name and picture, remembered (no "讀取中…" every time the page opens)
  const { value: profile } = useCached<Profile>(signedIn ? "spotify.me" : null, () => spotifyApi("/me").then((r) => (r.ok ? (r.json() as Promise<Profile>) : undefined)));
  // signed in through an app that hasn't added you (development mode): Spotify lets the sign-in through, then
  // answers every call with 403 "Check settings on developer.spotify.com/dashboard, the user may not be registered."
  const [notListed, setNotListed] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    void spotifyApi("/me")
      .then(async (r) => alive && setNotListed(r.status === 403 && /not (be )?registered|developer\.spotify\.com\/dashboard|developer dashboard/i.test(await r.text())))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [signedIn]);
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
        {notListed && (
          <div className="space-y-2 rounded-xl bg-warning/10 px-4 py-3 text-xs">
            <p className="text-warning">{spotifyClientIdSource() === "site" ? t("notListedSite") : t("notListedOwn")}</p>
            {spotifyClientIdSource() === "site" && (
              <OwnAppGuide
                onSaved={() => {
                  disconnectSpotify();
                  spotifySignOut();
                  clearCache("spotify.");
                  bump((n) => n + 1);
                }}
              />
            )}
          </div>
        )}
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
          <p className="text-xs text-muted-foreground">{source ? t("notLinked") : t("needOwnApp")}</p>
        </div>
        {source && (
          <Button size="sm" variant="primary" onClick={login} disabled={!place.ok && !("hop" in place && place.hop)}>
            {t("link")}
          </Button>
        )}
      </div>
      {!place.ok && !("hop" in place && place.hop) && <p className="mt-2 text-xs leading-relaxed text-warning">{place.why}</p>}
      {/* anyone can bring their own Spotify app (a site's own admits only the people its owner added) */}
      <ClientIdForm site={source === "site"} onChange={() => bump((n) => n + 1)} />
    </div>
  );
}

/**
 * Your own Spotify app (free, about five minutes): a Spotify app in development mode lets in only the people its
 * owner adds, so the way to Spotify that always works is being the owner of one. Shown to everyone; with a site
 * app present it starts folded (it may already let you in).
 */
function ClientIdForm({ onChange, site }: { onChange: () => void; site: boolean }) {
  const t = useTranslations("services");
  const own = typeof window !== "undefined" && spotifyClientIdSource() === "own" ? spotifyClientId() : null;
  const [open, setOpen] = useState(false);
  if (own && !open)
    return (
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
        <span>
          {t("yourApp")}
          <code className="text-foreground">
            {own.slice(0, 6)}…{own.slice(-4)}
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
  if (site && !open && !own)
    return (
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
        <span className="leading-relaxed">{t("siteAppNote")}</span>
        <Button size="sm" variant="ghost" className="shrink-0" onClick={() => setOpen(true)}>
          {t("useOwnApp")}
        </Button>
      </div>
    );
  return (
    <div className="mt-3 border-t border-border pt-3">
      <OwnAppGuide
        onSaved={() => {
          setOpen(false);
          onChange();
        }}
      />
    </div>
  );
}

const copy = (text: string, done: string) =>
  void navigator.clipboard
    ?.writeText(text)
    .then(() => toast.success(done))
    .catch(() => toast.error(text));

/** The steps to make a Spotify app and paste its Client ID, with the redirect address and a prompt to copy. */
function OwnAppGuide({ onSaved }: { onSaved: () => void }) {
  const t = useTranslations("services");
  const [id, setId] = useState("");
  const uri = typeof window !== "undefined" ? redirectUri().replace("//localhost", "//127.0.0.1") : "/spotify-callback";
  return (
    <form
      className="space-y-2.5 text-xs text-muted-foreground"
      aria-label={t("ownAppTitle")}
      onSubmit={(e) => {
        e.preventDefault();
        if (!setOwnClientId(id)) return toast.error(t("badClientId"));
        toast.success(t("savedClientId"));
        setId("");
        onSaved();
      }}
    >
      <p className="font-medium text-foreground">{t("ownAppTitle")}</p>
      <p className="leading-relaxed">{t("ownAppWhy")}</p>
      <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed">
        <li>
          {t("step1Before")}
          <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-2">
            developer.spotify.com/dashboard
          </a>
          {t("step1After")}
        </li>
        <li>
          {t("step2")}
          <span className="mt-1 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-foreground/10 px-1.5 py-0.5 text-foreground select-all">{uri}</code>
            <Button type="button" size="sm" variant="ghost" onClick={() => copy(uri, t("copied"))}>
              {t("copy")}
            </Button>
          </span>
        </li>
        <li>{t("step3")}</li>
        <li>{t("step4")}</li>
      </ol>
      <div className="flex gap-2">
        <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Client ID" aria-label="Spotify Client ID" />
        <Button type="submit" variant="secondary" disabled={id.trim().length < 32}>
          {t("save")}
        </Button>
      </div>
      <p className="flex flex-wrap items-center gap-1">
        {t("askAi")}
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => copy(t("aiPrompt", { uri }), t("promptCopied"))}>
          {t("copyPrompt")}
        </Button>
      </p>
    </form>
  );
}
