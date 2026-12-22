"use client";

import { useRoomUi } from "@/features/room/store";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { ChevronDown, ExternalLink, Heart, LogIn, Maximize2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, X } from "lucide-react";
import { VolumeRow } from "./VolumeRow";
import { useFoldOnPanel, usePlayerOpen } from "./usePlayerOpen";
import { CardCover } from "./CoverBackdrop";
import { MiniPlayer } from "./MiniPlayer";
import { useRoomPrefs } from "@/features/room/store";
import { Button, Skeleton, Slider, Toolbar, ToolbarItem, cn, toast } from "@yuhuanowo/yunui";
import { loadSiteClientId, spotifyClientId, spotifySignOut, startSpotifyLogin, useSpotifyAuth } from "./spotify-auth";
import { connectSpotify, disconnectSpotify, playOnNook, readCurrentPlayback, remote$, sdk$, useSpotifySdk } from "./spotify-sdk";
import { useMusic } from "@/engines/music";
import { useTranslations } from "next-intl";
import { parseSpotifyUrl } from "@/engines/music/sources/spotify";

/*
 * Spotify as a floating mini player. The official iFrame API owns playback
 * (full tracks when the listener is signed in to Spotify in this browser, 30 s
 * previews otherwise); oEmbed gives us the cover and title to draw our own card.
 */

interface Controller {
  play(): void;
  togglePlay(): void;
  seek(seconds: number): void;
  loadUri(uri: string): void;
  destroy(): void;
  addListener(ev: "ready" | "playback_update", cb: (e: { data: { isPaused: boolean; position: number; duration: number } }) => void): void;
}
interface IFrameApi {
  createController(el: HTMLElement, opts: { uri: string; width: string; height: number }, cb: (c: Controller) => void): void;
}
declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameApi) => void;
  }
}

/** How long the controller script may take before the plain embed is used instead. */
const API_WAIT_MS = 8000;

let apiPromise: Promise<IFrameApi> | null = null;
/**
 * Spotify's controller script, or a rejection when it can't run here: it didn't load in time, it failed, or the page's
 * content security policy blocked it (Spotify has shipped builds of it that run every module through eval(), which
 * this site's policy rightly forbids). The caller then shows Spotify's own embed, which plays inside its own frame.
 */
function loadApi() {
  apiPromise ??= new Promise<IFrameApi>((resolve, reject) => {
    const fail = (why: string) => {
      cleanup();
      reject(new Error(why));
    };
    const onCsp = (e: SecurityPolicyViolationEvent) => {
      if (/spotify/i.test(e.sourceFile || e.blockedURI)) fail(`blocked by the content security policy (${e.violatedDirective})`);
    };
    const timer = window.setTimeout(() => fail("timed out"), API_WAIT_MS);
    const cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener("securitypolicyviolation", onCsp);
    };
    document.addEventListener("securitypolicyviolation", onCsp);
    window.onSpotifyIframeApiReady = (api) => {
      cleanup();
      resolve(api);
    };
    const s = document.createElement("script");
    s.src = "https://open.spotify.com/embed/iframe-api/v1";
    s.async = true;
    s.onerror = () => fail("did not load");
    document.body.appendChild(s);
  });
  return apiPromise;
}

let controller: Controller | null = null;

export const useSpotify = create<{
  ready: boolean;
  /** Spotify's controller couldn't run here: its own embed plays instead, controlled from inside it */
  plain: boolean;
  paused: boolean;
  position: number;
  duration: number;
  title: string;
  cover: string | null;
}>()(() => ({
  ready: false,
  plain: false,
  paused: true,
  position: 0,
  duration: 0,
  title: "",
  cover: null,
}));

export const spotify = {
  toggle: () => controller?.togglePlay(),
  seekBy: (sec: number) => {
    const { position, duration } = useSpotify.getState();
    controller?.seek(Math.max(0, Math.min(duration / 1000, position / 1000 + sec)));
  },
};

export function SpotifyFloat() {
  const source = useMusic((s) => s.source);
  const url = useMusic((s) => s.spotifyUrl);
  const parsed = parseSpotifyUrl(url);
  const sdkStatus = useSpotifySdk((x) => x.status);
  const signedIn = useSpotifyAuth((x) => x.signedIn);
  if (source !== "spotify" || !parsed) return null;
  // signed in with Spotify (Premium): full tracks through the Web Playback SDK
  if (signedIn && sdkStatus !== "premium-required" && sdkStatus !== "error") return <SdkPlayer kind={parsed.kind} id={parsed.id} url={url} />;
  return <Player kind={parsed.kind} id={parsed.id} url={url} />;
}

const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, "0")}`;

/** Full-track player: Nook is a Spotify Connect device. Spotify's cover, names and a link back stay visible (their terms). */
function SdkPlayer({ kind, id, url }: { kind: string; id: string; url: string }) {
  const tt = useTranslations("music");
  const style = useRoomPrefs((x) => x.playerStyle);
  const s = useSpotifySdk();
  const [expanded, setExpanded] = useState(false);
  usePlayerOpen(expanded);
  useFoldOnPanel(expanded, () => setExpanded(false));
  const started = s.startedKey;
  const [now, setNow] = useState(0);
  const key = `${kind}:${id}`;
  // the list's own cover and name, from the first moment (before Spotify reports a track)
  const [list, setList] = useState<{ url: string; title?: string; thumbnail?: string } | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/oembed?url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { title?: string; thumbnail?: string } | null) => alive && j && setList({ url, ...j }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  const meta = list?.url === url ? list : null;

  useEffect(() => {
    void connectSpotify(useMusic.getState().volume);
    // show what Spotify is playing right away, and keep it fresh until Nook takes over
    void readCurrentPlayback();
    const id = window.setInterval(() => {
      if (!useSpotifySdk.getState().startedKey) void readCurrentPlayback();
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);
  // progress bar moves between Spotify's state events
  useEffect(() => {
    if (s.paused) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [s.paused]);

  // it was playing here before the page reloaded: pick it back up on its own once connected
  // (browsers that already let this site play sound allow it; others wait for a press)
  const autoTried = useRef(false);
  useEffect(() => {
    const r = s.remote;
    if (autoTried.current || s.status !== "ready" || !r || started === key) return;
    if (r.context !== `spotify:${kind}:${id}` || r.device !== "窩 Nook" /* i18n: keep (the device name Nook reports) */ || !r.playing) return;
    autoTried.current = true;
    void playOnNook(kind, id).catch(() => {});
  }, [s.status, s.remote, started, key, kind, id]);

  // Spotify is busy elsewhere (your phone, the desktop app): this card shows and drives that,
  // instead of the list the room last opened
  const away = started !== key && s.remote?.title && s.remote.device !== "窩 Nook" /* i18n: keep (the device name Nook reports) */ ? s.remote : null;
  const press = async () => {
    if (started === key) return sdk$.toggle();
    if (away) return remote$.toggle();
    try {
      await playOnNook(kind, id);
    } catch (e) {
      console.warn("[nook spotify] press failed", e);
      toast.error(tt("spf.notStarted"), useSpotifySdk.getState().problem ?? (e as Error).message);
    }
  };
  const playing = away ? away.playing : !s.paused && started === key;
  const pos = Math.min(s.duration, s.position + (playing && now > s.at ? now - s.at : 0));
  const ready = s.status === "ready";
  const mine = started === key && !!s.title;
  // before Nook plays: Spotify's own current song, if it's this list (on any device)
  const remote = !mine && s.remote && (away || s.remote.context === `spotify:${kind}:${id}`) ? s.remote : null;
  const title = mine ? s.title : remote ? remote.title : (meta?.title ?? "Spotify");
  const sub = mine
    ? s.artist
    : remote
      ? remote.device && remote.device !== "窩 Nook" /* i18n: keep (the device name Nook reports) */
        ? tt(remote.playing ? "spf.remoteOn" : "spf.remoteStopped", { artist: remote.artist, device: remote.device })
        : remote.artist
      : s.remote && s.remote.playing
        ? tt("spf.remoteLine", { device: s.remote.device, title: s.remote.title })
        : ready
          ? tt("spf.pressToStart")
          : tt("spf.connecting");
  const cover = mine ? s.cover : remote ? remote.cover : (meta?.thumbnail ?? null);
  const playItem = <ToolbarItem label={playing ? tt("pause") : tt("play")} icon={playing ? <Pause /> : <Play />} onClick={() => void press()} disabled={!ready && !away} />;
  const next = away ? remote$.next : sdk$.next;

  return (
    <div className="nook-ui nook-float nook-swap pointer-events-auto">
      {expanded ? (
        <div className="relative isolate w-80 overflow-hidden rounded-3xl border border-border bg-background/80 shadow-md backdrop-blur-xl">
          <CardCover src={cover} />
          <div className="relative flex items-center gap-3 p-3 pb-0">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
            ) : (
              <Skeleton className="size-16 shrink-0 rounded-xl" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{title}</p>
              <p className="truncate text-xs text-muted-foreground">{sub}</p>
              {started === key && s.album && <p className="truncate text-[11px] text-muted-foreground/80">{s.album}</p>}
            </div>
            {started === key && s.trackId && (
              <ToolbarItem
                label={s.liked ? tt("unlike") : tt("like")}
                icon={<Heart className={s.liked ? "fill-[#1db954] text-[#1db954]" : undefined} />}
                pressed={!!s.liked}
                onClick={async () => {
                  if (!(await sdk$.like())) toast.info(tt("spf.likeNeedsLogin"), tt("spf.likeNeedsLoginHint"));
                }}
                className="self-start"
              />
            )}
            <ToolbarItem label={tt("media.collapse")} icon={<ChevronDown />} onClick={() => setExpanded(false)} className="self-start" />
          </div>
          <div className="relative space-y-3 p-4 pt-3">
            {s.problem && <p className="text-xs leading-relaxed text-warning">{s.problem}</p>}
            <div className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
              <span>{mmss(pos)}</span>
              <Slider size="sm" label={tt("position")} value={[pos]} max={Math.max(1, s.duration)} step={1000} onValueChange={([v]) => sdk$.seek(v)} disabled={!playing && started !== key} />
              <span className="text-right">{mmss(s.duration)}</span>
            </div>
            <div className="flex items-center justify-between">
              <ToolbarItem label={s.shuffle ? tt("media.unshuffle") : tt("media.shuffle")} icon={<Shuffle />} pressed={s.shuffle} onClick={sdk$.shuffle} disabled={started !== key} />
              <div className="flex items-center gap-2">
                <ToolbarItem label={tt("previous")} icon={<SkipBack />} onClick={sdk$.prev} disabled={started !== key} />
                <Button variant="primary" size="icon" aria-label={playing ? tt("pause") : tt("play")} onClick={() => void press()} disabled={!ready}>
                  {playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
                </Button>
                <ToolbarItem label={tt("next")} icon={<SkipForward />} onClick={next} disabled={started !== key && !away} />
              </div>
              <ToolbarItem
                label={[tt("spf.repeatAll"), tt("spf.repeatOne"), tt("spf.repeatOff")][s.repeat]}
                icon={s.repeat === 2 ? <Repeat1 /> : <Repeat />}
                pressed={s.repeat > 0}
                onClick={sdk$.repeat}
                disabled={started !== key}
              />
            </div>
            <VolumeRow />
            {started === key && s.upNext.length > 0 && (
              <div>
                <p className="mb-1.5 text-[11px] text-muted-foreground">{tt("spf.upNext")}</p>
                <ul className="space-y-1.5">
                  {s.upNext.map((t, i) => (
                    <li key={i} className="flex items-center gap-2.5 text-xs">
                      {t.cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={t.cover} alt="" className="size-7 rounded-md object-cover" />
                      ) : (
                        <span className="size-7 rounded-md bg-muted" />
                      )}
                      <span className="min-w-0 flex-1 truncate">
                        {t.name}
                        <span className="text-muted-foreground"> · {t.artist}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted-foreground">
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">
                {tt("spf.openInSpotify")}
                <ExternalLink className="size-3" />
              </a>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => {
                  disconnectSpotify();
                  spotifySignOut();
                  useMusic.setState({});
                }}
              >
                {tt("spf.signOut")}
              </Button>
            </div>
          </div>
        </div>
      ) : style !== "pill" ? (
        <MiniPlayer
          style={style}
          onExpand={() => setExpanded(true)}
          onClose={() => {
            sdk$.pause();
            void useMusic.getState().setSource("generative");
          }}
        />
      ) : (
        <Toolbar label="Spotify" className="max-w-[calc(100vw-32px)] pl-1">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt="" className={cn("size-9 shrink-0 rounded-full object-cover", playing && "animate-[spin_12s_linear_infinite]")} />
          ) : (
            <Skeleton className="size-9 shrink-0 rounded-full" />
          )}
          <span className="mr-1 ml-2.5 max-w-40 truncate text-sm font-medium">{title}</span>
          {playItem}
          <ToolbarItem label={tt("next")} icon={<SkipForward />} onClick={next} disabled={started !== key && !away} className="max-sm:hidden" />
          <ToolbarItem label={tt("expand")} icon={<Maximize2 />} onClick={() => setExpanded(true)} className="max-sm:hidden" />
          <ToolbarItem
            label={tt("spf.closeSpotify")}
            icon={<X />}
            onClick={() => {
              sdk$.pause();
              void useMusic.getState().setSource("generative");
            }}
          />
        </Toolbar>
      )}
    </div>
  );
}

function Player({ kind, id, url }: { kind: string; id: string; url: string }) {
  const tt = useTranslations("music");
  const style = useRoomPrefs((x) => x.playerStyle);
  const host = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  usePlayerOpen(expanded);
  useFoldOnPanel(expanded, () => setExpanded(false));
  // subscribe field by field: playback_update fires many times a second, the card only needs these
  const ready = useSpotify((x) => x.ready);
  const paused = useSpotify((x) => x.paused);
  const duration = useSpotify((x) => x.duration);
  const title = useSpotify((x) => x.title);
  const cover = useSpotify((x) => x.cover);
  const plain = useSpotify((x) => x.plain);
  // Spotify's own embed is the player now: show it once (it is hidden while folded; our buttons can't reach into it)
  const [shownPlain, setShownPlain] = useState(false);
  if (plain && !shownPlain) {
    setShownPlain(true);
    setExpanded(true);
  }

  // cover + title
  useEffect(() => {
    let alive = true;
    fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`)
      .then((r) => r.json())
      .then((j: { title?: string; thumbnail_url?: string }) => alive && useSpotify.setState({ title: j.title ?? "Spotify", cover: j.thumbnail_url ?? null }))
      .catch(() => alive && useSpotify.setState({ title: "Spotify", cover: null }));
    return () => {
      alive = false;
    };
  }, [url]);

  // one controller for the page; switching links reloads the same player
  useEffect(() => {
    const uri = `spotify:${kind}:${id}`;
    if (controller) {
      controller.loadUri(uri);
      controller.play();
      return;
    }
    let alive = true;
    const plainEmbed = (why: unknown) => {
      if (!alive || !host.current) return;
      console.warn("[nook] Spotify's controller is not available, using its plain embed:", why instanceof Error ? why.message : why);
      const frame = document.createElement("iframe");
      frame.src = `https://open.spotify.com/embed/${kind}/${id}`;
      frame.width = "100%";
      frame.height = "80";
      frame.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      frame.loading = "lazy";
      frame.title = "Spotify";
      frame.style.border = "0";
      host.current.replaceChildren(frame);
      useSpotify.setState({ plain: true, ready: false });
    };
    void loadApi().then((api) => {
      if (!alive || !host.current) return;
      const el = document.createElement("div");
      host.current.appendChild(el);
      api.createController(el, { uri, width: "100%", height: 80 }, (c) => {
        controller = c;
        c.addListener("ready", () => {
          useSpotify.setState({ ready: true });
          // picking a list in the panel means "play it": no second press
          c.play();
        });
        c.addListener("playback_update", (e) => useSpotify.setState({ paused: e.data.isPaused, position: e.data.position, duration: e.data.duration }));
      });
    }, plainEmbed);
    return () => {
      alive = false;
    };
  }, [kind, id]);

  useEffect(
    () => () => {
      controller?.destroy();
      controller = null;
      useSpotify.setState({ ready: false, plain: false, paused: true, position: 0, duration: 0 });
    },
    [],
  );

  // Spotify serves 30 s previews when the listener isn't signed in (or its cookies are blocked)
  const preview = duration > 0 && duration <= 31_000;

  const playItem = (
    <ToolbarItem label={paused ? tt("play") : tt("pause")} icon={paused ? <Play /> : <Pause />} onClick={plain ? () => setExpanded(true) : spotify.toggle} disabled={!ready && !plain} />
  );
  return (
    <div className="nook-ui nook-float nook-swap pointer-events-auto">
      {/* the host div keeps its place in the tree in both states, so the official player never reloads */}
      <div className={cn(expanded && "relative isolate w-80 overflow-hidden rounded-3xl border border-border bg-background/80 shadow-md backdrop-blur-xl")}>
        {expanded && <CardCover src={cover} />}
        {expanded && (
          <div className="nook-swap relative">
            {cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover} alt="" className="aspect-square w-full object-cover" />
            )}
            <ToolbarItem label={tt("media.collapse")} icon={<ChevronDown />} onClick={() => setExpanded(false)} className="absolute top-2 right-2 bg-background/70 backdrop-blur-xl" />
          </div>
        )}
        {!expanded && style !== "pill" && (
          <MiniPlayer style={style} onExpand={() => setExpanded(true)} expandLabel={tt("spf.enlarge")} onClose={() => void useMusic.getState().setSource("generative")} />
        )}
        {!expanded && style === "pill" && (
          <Toolbar label="Spotify" className="max-w-[calc(100vw-32px)] pl-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover ?? undefined} alt="" className={cn("size-9 shrink-0 rounded-full bg-muted object-cover", !paused && "animate-[spin_12s_linear_infinite]")} />
            <span className="mr-1 ml-2.5 max-w-40 truncate text-sm font-medium">{title || "Spotify"}</span>
            {playItem}
            <ToolbarItem label={tt("spf.enlarge")} icon={<Maximize2 />} onClick={() => setExpanded(true)} className="max-sm:hidden" />
            <ToolbarItem label={tt("spf.closeSpotify")} icon={<X />} onClick={() => void useMusic.getState().setSource("generative")} />
          </Toolbar>
        )}
        {/* Spotify's own player (title, controls, preview badge): clipped to its 80px card, no second copy of ours */}
        <div ref={host} className={cn("relative overflow-hidden rounded-xl [&_iframe]:block [&_iframe]:rounded-xl", expanded ? "m-2 h-20" : "pointer-events-none absolute bottom-0 left-0 h-0 w-80")} />
        {expanded && <SignInHint preview={preview} />}
      </div>
    </div>
  );
}

/** Embed mode: explain the 30 s limit honestly and offer the real fix. */
function SignInHint({ preview }: { preview: boolean }) {
  const tt = useTranslations("music");
  const premium = useSpotifySdk((x) => x.status) === "premium-required";
  // re-renders when the site's Client ID arrives from the server
  useSpotifyAuth((x) => x.site);
  useEffect(loadSiteClientId, []);
  const can = !!spotifyClientId();
  return (
    <div className="relative space-y-2 px-3 pb-3 text-xs leading-relaxed text-muted-foreground">
      {premium ? (
        <p>{tt("spf.premium")}</p>
      ) : (
        <>
          {preview && <p>{tt("spf.preview")}</p>}
          {can ? (
            <Button size="sm" variant="secondary" className="w-full" onClick={() => void startSpotifyLogin().catch((e: Error) => toast.error(tt("spf.signInFail"), e.message))}>
              <LogIn className="size-4" />
              {tt("spf.signInFull")}
            </Button>
          ) : (
            <>
              <p>{tt("spf.signInHint")}</p>
              <Button size="sm" variant="secondary" className="w-full" onClick={() => useRoomUi.getState().setSettings(true, "account")}>
                {tt("spf.setUp")}
              </Button>
            </>
          )}
        </>
      )}
    </div>
  );
}
