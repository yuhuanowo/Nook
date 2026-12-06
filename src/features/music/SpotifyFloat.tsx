"use client";

import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { ChevronDown, Maximize2, Pause, Play, X } from "lucide-react";
import { Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { useMusic } from "@/engines/music";
import { parseSpotifyUrl } from "@/engines/music/sources/spotify";

/*
 * Spotify as a floating mini player. The official iFrame API owns playback
 * (full tracks when the listener is signed in to Spotify in this browser, 30 s
 * previews otherwise); oEmbed gives us the cover and title to draw our own card.
 */

interface Controller {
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

let apiPromise: Promise<IFrameApi> | null = null;
function loadApi() {
  apiPromise ??= new Promise((resolve) => {
    window.onSpotifyIframeApiReady = resolve;
    const s = document.createElement("script");
    s.src = "https://open.spotify.com/embed/iframe-api/v1";
    s.async = true;
    document.body.appendChild(s);
  });
  return apiPromise;
}

let controller: Controller | null = null;

export const useSpotify = create<{ ready: boolean; paused: boolean; position: number; duration: number; title: string; cover: string | null }>()(() => ({
  ready: false,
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
  if (source !== "spotify" || !parsed) return null;
  return <Player kind={parsed.kind} id={parsed.id} url={url} />;
}

function Player({ kind, id, url }: { kind: string; id: string; url: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  // subscribe field by field: playback_update fires many times a second, the card only needs these
  const ready = useSpotify((x) => x.ready);
  const paused = useSpotify((x) => x.paused);
  const duration = useSpotify((x) => x.duration);
  const title = useSpotify((x) => x.title);
  const cover = useSpotify((x) => x.cover);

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
      return;
    }
    let alive = true;
    void loadApi().then((api) => {
      if (!alive || !host.current) return;
      const el = document.createElement("div");
      host.current.appendChild(el);
      api.createController(el, { uri, width: "100%", height: 80 }, (c) => {
        controller = c;
        c.addListener("ready", () => useSpotify.setState({ ready: true }));
        c.addListener("playback_update", (e) => useSpotify.setState({ paused: e.data.isPaused, position: e.data.position, duration: e.data.duration }));
      });
    });
    return () => {
      alive = false;
    };
  }, [kind, id]);

  useEffect(
    () => () => {
      controller?.destroy();
      controller = null;
      useSpotify.setState({ ready: false, paused: true, position: 0, duration: 0 });
    },
    [],
  );

  // Spotify serves 30 s previews when the listener isn't signed in (or its cookies are blocked)
  const preview = duration > 0 && duration <= 31_000;

  const playItem = (
    <ToolbarItem label={paused ? "播放" : "暫停"} icon={paused ? <Play /> : <Pause />} onClick={spotify.toggle} disabled={!ready} />
  );
  return (
    <div className="nook-ui nook-swap pointer-events-auto absolute bottom-[calc(var(--edge)+44px)] left-[var(--edge)] max-sm:bottom-[66px] max-sm:left-1/2 max-sm:-translate-x-1/2">
      {/* the host div keeps its place in the tree in both states, so the official player never reloads */}
      <div className={cn(expanded && "w-80 overflow-hidden rounded-3xl border border-border bg-background/80 shadow-md backdrop-blur-xl")}>
        {expanded && (
          <div className="nook-swap relative">
            {cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover} alt="" className="aspect-square w-full object-cover" />
            )}
            <ToolbarItem label="縮小" icon={<ChevronDown />} onClick={() => setExpanded(false)} className="absolute top-2 right-2 bg-background/70 backdrop-blur-xl" />
          </div>
        )}
        {!expanded && (
          <Toolbar label="Spotify" className="max-w-[calc(100vw-32px)] pl-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover ?? undefined} alt="" className={cn("size-9 shrink-0 rounded-full bg-muted object-cover", !paused && "animate-[spin_12s_linear_infinite]")} />
            <span className="mr-1 ml-2.5 max-w-40 truncate text-sm font-medium">{title || "Spotify"}</span>
            {playItem}
            <ToolbarItem label="放大封面" icon={<Maximize2 />} onClick={() => setExpanded(true)} className="max-sm:hidden" />
            <ToolbarItem label="關閉 Spotify" icon={<X />} onClick={() => void useMusic.getState().setSource("generative")} />
          </Toolbar>
        )}
        {/* Spotify's own player (title, controls, preview badge): clipped to its 80px card, no second copy of ours */}
        <div ref={host} className={cn("overflow-hidden rounded-xl [&_iframe]:block [&_iframe]:rounded-xl", expanded ? "m-2 h-20" : "pointer-events-none absolute bottom-0 left-0 h-0 w-80")} />
        {expanded && preview && (
          <p className="px-3 pb-3 text-xs leading-relaxed text-muted-foreground">
            這是 Spotify 嵌入播放器的試聽（30 秒）：瀏覽器擋了它讀取你的 Spotify 登入狀態，不是你的問題。
          </p>
        )}
      </div>
    </div>
  );
}
