"use client";

import { useFixedVolume } from "@/features/music/useFixedVolume";
import { useEffect, useState } from "react";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { Button, ChoiceCard, IconButton, Input, SegmentedSelect, Slider, cn, toast } from "@yuhuanowo/yunui";
import { loadManifest } from "@/engines/music/sources/library";
import { platformName, parseMusicLink, type LinkPlatform } from "@/engines/music/sources/links";
import { PanelHeader } from "./PanelHeader";
import { BrandTile } from "@yuhuanowo/yunui/patterns";
import { LINK_BRAND } from "@/features/music/brand";
import { useSpotifyAuth } from "@/features/music/spotify-auth";
import { useRoomPrefs, useRoomUi } from "../store";
import { usePlayerShapes } from "../RoomMenu";
import { MusicBars } from "@/features/music/MusicBars";
import { SpotifyLibrary } from "@/features/music/SpotifyLibrary";
import { YOUTUBE_STATIONS, useMusic, type Mood, type SourceId } from "@/engines/music";
import { useTranslations } from "next-intl";

type Tab = "generative" | "library" | "youtube" | "spotify" | "links";

const TABS: { value: Tab }[] = [{ value: "generative" }, { value: "library" }, { value: "youtube" }, { value: "spotify" }, { value: "links" }];
const MOODS: Mood[] = ["chill", "jazzy", "sleepy", "piano", "ambient", "bossa", "chiptune"];
/** the tab you were last on (opening the panel goes back there, not to 即時生成) */
const TAB_KEY = "nook.music.tab";
const TAB_VALUES = TABS.map((t) => t.value);
const tabOf = (s: SourceId): Tab => (s === "spotify" || s === "link" ? "links" : s);

/** YouTube's 16:9 still (mqdefault has no letterbox bars) */
const thumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

export function MusicPanel() {
  const tt = useTranslations("room.panels.music");
  const source = useMusic((s) => s.source);
  const spotify = useSpotifyAuth((x) => x.signedIn);
  const [tab, setTabState] = useState<Tab>(() => {
    const last = typeof localStorage !== "undefined" ? (localStorage.getItem(TAB_KEY) as Tab | null) : null;
    if (last && TAB_VALUES.includes(last)) return last;
    return source === "spotify" && spotify ? "spotify" : tabOf(source);
  });
  const setTab = (t: Tab) => {
    setTabState(t);
    localStorage.setItem(TAB_KEY, t);
  };
  // the self-hosted library only shows up once it actually has tracks
  const [hasLibrary, setHasLibrary] = useState(false);
  useEffect(() => {
    void loadManifest().then(
      (l) => setHasLibrary(l.length > 0),
      () => {},
    );
  }, []);
  // Spotify's own tab once you've connected it (signed out, a Spotify link still plays from 我的連結)
  const tabs = TABS.filter((x) => (x.value !== "library" || hasLibrary || source === "library") && (x.value !== "spotify" || spotify)).map((x) => ({ value: x.value, label: tt(`tabs.${x.value}`) }));
  const shown = tabs.some((t) => t.value === tab) ? tab : "generative";

  return (
    <div>
      <PanelHeader title={tt("title")} meta={tt(`meta.${shown}`)} tabs={{ options: tabs, value: shown, onChange: setTab }} />
      <div key={shown} className="nook-swap">
        {shown === "youtube" ? <Stations /> : shown === "links" ? <Links /> : shown === "spotify" ? <SpotifyLibrary /> : <Generated tab={shown} />}
      </div>
      <Volume />
    </div>
  );
}

/* ------------------------------ generated / library ------------------------------ */

function Generated({ tab }: { tab: "generative" | "library" }) {
  const tt = useTranslations("room.panels.music");
  const m = useMusic();
  const active = m.source === tab;
  const fallback = tab === "generative" ? tt("generated") : tt("library");
  const title = active ? (m.track?.title ?? fallback) : fallback;
  const artist = active && m.track?.artist ? m.track.artist : tt(`moods.${m.mood}`);
  const press = async () => {
    if (!active) {
      await m.setSource(tab);
      const msg = await useMusic.getState().play();
      if (msg) toast.info(msg);
      return;
    }
    const msg = await m.toggle();
    if (msg) toast.info(msg);
  };
  return (
    <>
      <div className="flex items-center gap-3.5 max-sm:gap-2">
        <div
          className="grid size-14 shrink-0 max-sm:size-12 place-items-center rounded-xl bg-[linear-gradient(135deg,#3b3256,#c27a5a)] bg-cover bg-center p-3 text-white/90"
          style={active && m.track?.artwork ? { backgroundImage: `url(${m.track.artwork})` } : undefined}
          aria-hidden
        >
          {/* live bars over the cover (generated songs have one too) */}
          {(tab === "generative" || !m.track?.artwork) && <MusicBars count={5} playing={active && m.playing} className="h-7 w-8 drop-shadow-[0_1px_2px_rgb(0_0_0/0.5)]" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          <p className="truncate text-xs text-muted-foreground">{artist}</p>
        </div>
        <IconButton label={tt("prev")} icon={<SkipBack className="size-[18px]" />} onClick={m.prev} disabled={!active} />
        <Button variant="primary" size="icon" aria-label={active && m.playing ? tt("pause") : tt("play")} onClick={() => void press()} className="shrink-0">
          {active && m.playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
        </Button>
        <IconButton label={tt("next")} icon={<SkipForward className="size-[18px]" />} onClick={m.next} disabled={!active} />
      </div>
      <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5" role="radiogroup" aria-label={tt("styles")}>
        {MOODS.map((x) => (
          <Button
            key={x}
            size="sm"
            role="radio"
            aria-checked={m.mood === x}
            // every style is a chip, like the sound grid: the chosen one is filled
            variant={m.mood === x ? "primary" : "secondary"}
            className="min-w-0 px-1"
            onClick={() => m.setMood(x)}
          >
            {tt(`moods.${x}`)}
          </Button>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------ stations ----------------------------------- */

function Stations() {
  const tt = useTranslations("room.panels.music");
  const source = useMusic((s) => s.source);
  const station = useMusic((s) => s.youtubeStation);
  const playing = useMusic((s) => s.playing);
  const pick = async (id: string) => {
    const m = useMusic.getState();
    if (m.source === "youtube" && m.youtubeStation === id) {
      const msg = await m.toggle();
      if (msg) toast.info(msg);
      return;
    }
    m.setYoutubeStation(id);
    if (m.source !== "youtube") await m.setSource("youtube");
    const msg = await useMusic.getState().play();
    if (msg) toast.info(msg);
  };
  return (
    <div className="-mr-2 grid max-h-[min(48vh,420px)] grid-cols-2 gap-2 overflow-y-auto pr-2">
      {YOUTUBE_STATIONS.map((st) => {
        const on = source === "youtube" && station === st.id;
        return (
          <ChoiceCard
            key={st.id}
            selected={on}
            onClick={() => void pick(st.id)}
            media={
              <span className="relative block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb(st.videoId)} alt="" loading="lazy" className="aspect-video w-full object-cover" />
                {on && (
                  <span className="absolute right-1.5 bottom-1.5 grid size-7 place-items-center rounded-full bg-background/80 backdrop-blur">
                    {playing ? <Pause className="size-3.5" /> : <Play className="ml-0.5 size-3.5" />}
                  </span>
                )}
              </span>
            }
            title={st.name.replace("Lofi Girl · ", "")}
            description={on ? (playing ? tt("playing") : tt("paused")) : "Lofi Girl"}
          />
        );
      })}
    </div>
  );
}

/* -------------------------------------- links ------------------------------------ */

const PLATFORMS: LinkPlatform[] = ["youtube", "spotify", "soundcloud", "apple", "netease"];

function Links() {
  const tt = useTranslations("room.panels.music");
  const recent = useMusic((s) => s.recentLinks);
  const source = useMusic((s) => s.source);
  const link = useMusic((s) => s.link);
  const spotifyUrl = useMusic((s) => s.spotifyUrl);
  const [url, setUrl] = useState("");
  const parsed = parseMusicLink(url);
  const playing = useMusic((s) => s.playing);
  const current = source === "link" ? link : source === "spotify" ? parseMusicLink(spotifyUrl)?.url : null;

  const play = async (u: string) => {
    const ok = await useMusic.getState().playLink(u);
    if (!ok) toast.error(tt("unknownTitle"), tt("unknownSupport"));
    else setUrl("");
  };

  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void play(url);
        }}
      >
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={tt("pastePlaceholder")} aria-label={tt("linkLabel")} />
        <Button type="submit" variant="primary" disabled={!url.trim()}>
          {tt("playButton")}
        </Button>
      </form>
      {url.trim() && (
        <p className="mt-2 text-xs text-muted-foreground">{parsed ? platformName(parsed.platform) : tt("unknownHint", { list: PLATFORMS.map((p) => platformName(p)).join(tt("joiner")) })}</p>
      )}

      {recent.length > 0 && (
        <ul className="mt-4 space-y-1">
          {recent.map((r) => (
            <RecentLink key={r.url} r={r} on={current === r.url && (playing || source === "spotify")} onPlay={() => void play(r.url)} />
          ))}
        </ul>
      )}
      <SpotifyAccount />
    </div>
  );
}

/** One line: whether Spotify plays full tracks here; managing the link lives in Settings → 帳號. */
function SpotifyAccount() {
  const tt = useTranslations("room.panels.music");
  const signedIn = useSpotifyAuth((x) => x.signedIn);
  return (
    <div className="mt-4 flex min-h-8 items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
      <span>{signedIn ? tt("spotifyOn") : tt("spotifyOff")}</span>
      <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => useRoomUi.getState().setSettings(true, "account")}>
        {signedIn ? tt("manage") : tt("connect")}
      </Button>
    </div>
  );
}

function RecentLink({ r, on, onPlay }: { r: { url: string; platform: LinkPlatform; title?: string }; on: boolean; onPlay: () => void }) {
  const tt = useTranslations("room.panels.music");
  const [meta, setMeta] = useState<{ title?: string; thumbnail?: string } | null>(null);
  useEffect(() => {
    if (!["youtube", "soundcloud", "spotify"].includes(r.platform)) return;
    let alive = true;
    fetch(`/api/oembed?url=${encodeURIComponent(r.url)}`)
      .then((x) => (x.ok ? x.json() : null))
      .then((j: { title?: string; thumbnail?: string } | null) => {
        if (!alive || !j) return;
        setMeta(j);
        if (j.title) useMusic.getState().nameLink(r.url, j.title);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [r.url, r.platform]);
  const title = meta?.title ?? r.title ?? r.url.replace(/^https:\/\/(www\.)?/, "");
  return (
    <li className="group flex items-center gap-2.5 rounded-xl pr-1 pl-1.5 hover:bg-foreground/5">
      <Button variant="ghost" onClick={onPlay} className="h-auto min-w-0 flex-1 justify-start gap-2.5 px-0 py-1.5 text-left font-normal hover:bg-transparent">
        {meta?.thumbnail ? (
          <span className="size-9 shrink-0 rounded-xl bg-muted bg-cover bg-center" style={{ backgroundImage: `url(${meta.thumbnail})` }} />
        ) : (
          // no cover yet: the service's mark in YunUI's tile
          <BrandTile brand={LINK_BRAND[r.platform]} size={36} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{title}</span>
          <span className="block text-xs text-muted-foreground">
            {platformName(r.platform)}
            {on && tt("now")}
          </span>
        </span>
      </Button>
      <IconButton
        label={tt("removeFromList")}
        icon={<X />}
        className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        onClick={() => useMusic.getState().forgetLink(r.url)}
      />
    </li>
  );
}

/* ------------------------------------- volume ------------------------------------ */

function Volume() {
  const tt = useTranslations("room.panels.music");
  const shapes = usePlayerShapes();
  const source = useMusic((s) => s.source);
  const link = useMusic((s) => s.link);
  const volume = useMusic((s) => s.volume);
  const notice = useMusic((s) => s.notice);
  const playerStyle = useRoomPrefs((s) => s.playerStyle);
  const p = source === "link" ? parseMusicLink(link)?.platform : null;
  const fixed = useFixedVolume();
  // Spotify, Apple Music and NetEase players set their own volume
  const ours = source !== "spotify" && (source !== "link" || p === "youtube" || p === "soundcloud");
  return (
    <>
      {ours && (
        <div className="mt-4 grid grid-cols-[5rem_1fr_2rem] items-center gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>{tt("volume")}</span>
          {fixed ? (
            <span className="col-span-2">{tt("volumeFixed")}</span>
          ) : (
            <>
              <Slider label={tt("volumeLabel")} value={[Math.round(volume * 100)]} max={100} onValueChange={([v]) => useMusic.getState().setVolume(v / 100)} />
              <span className="text-right tabular-nums">{Math.round(volume * 100)}</span>
            </>
          )}
        </div>
      )}
      {/* the floating player's shape (also on its right-click, and in 設定 → 外觀) */}
      <div className={cn("grid grid-cols-[5rem_1fr] items-center gap-3 text-xs text-muted-foreground", ours ? "mt-3" : "mt-4 border-t border-border pt-3")}>
        <span>{tt("player")}</span>
        <div role="group" aria-label={tt("playerStyle")}>
          <SegmentedSelect options={shapes} value={playerStyle} onChange={(v) => useRoomPrefs.getState().set({ playerStyle: v })} />
        </div>
      </div>
      {notice && <p className="mt-3 text-xs text-warning">{notice}</p>}
    </>
  );
}
