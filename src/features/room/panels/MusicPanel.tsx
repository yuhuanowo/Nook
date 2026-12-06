"use client";

import { useEffect, useState } from "react";
import { Link2, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { Button, ChoiceCard, IconButton, Input, SegmentedSelect, Slider, toast } from "@yuhuanowo/yunui";
import { loadManifest } from "@/engines/music/sources/library";
import { PLATFORM_NAME, parseMusicLink, type LinkPlatform } from "@/engines/music/sources/links";
import { PanelHeader } from "./PanelHeader";
import { redirectUri, setOwnClientId, spotifyClientId, spotifyLoginPlace, spotifySignedIn, spotifySignOut, startSpotifyLogin } from "@/features/music/spotify-auth";
import { disconnectSpotify } from "@/features/music/spotify-sdk";
import { YOUTUBE_STATIONS, useMusic, type Mood, type SourceId } from "@/engines/music";

type Tab = "generative" | "library" | "youtube" | "links";

const TABS: { value: Tab; label: string }[] = [
  { value: "generative", label: "即時生成" },
  { value: "library", label: "曲庫" },
  { value: "youtube", label: "電台" },
  { value: "links", label: "我的連結" },
];
const MOODS: { value: Mood; label: string }[] = [
  { value: "chill", label: "放鬆" },
  { value: "jazzy", label: "爵士" },
  { value: "sleepy", label: "慵懶" },
];
const META: Record<Tab, string> = {
  generative: "即時生成，不會重複",
  library: "自架授權曲庫",
  youtube: "Lofi Girl 直播",
  links: "用各平台自己的播放器",
};
const tabOf = (s: SourceId): Tab => (s === "spotify" || s === "link" ? "links" : s);

/** YouTube's 16:9 still (mqdefault has no letterbox bars) */
const thumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

export function MusicPanel() {
  const source = useMusic((s) => s.source);
  const [tab, setTab] = useState<Tab>(tabOf(source));
  // the self-hosted library only shows up once it actually has tracks
  const [hasLibrary, setHasLibrary] = useState(false);
  useEffect(() => {
    void loadManifest().then((l) => setHasLibrary(l.length > 0), () => {});
  }, []);
  const tabs = TABS.filter((x) => x.value !== "library" || hasLibrary || source === "library");

  return (
    <div>
      <PanelHeader title="音樂" meta={META[tab]} />
      <SegmentedSelect options={tabs} value={tab} onChange={(t) => setTab(t as Tab)} className="mb-4" />
      <div key={tab} className="nook-swap">
        {tab === "youtube" ? <Stations /> : tab === "links" ? <Links /> : <Generated tab={tab} />}
      </div>
      <Volume />
    </div>
  );
}

/* ------------------------------ generated / library ------------------------------ */

function Generated({ tab }: { tab: "generative" | "library" }) {
  const m = useMusic();
  const active = m.source === tab;
  const title = active ? (m.track?.title ?? (tab === "generative" ? "生成音樂" : "曲庫")) : tab === "generative" ? "生成音樂" : "曲庫";
  const artist = active ? (m.track?.artist ?? META[tab]) : META[tab];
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
      <div className="flex items-center gap-3.5">
        <div
          className="size-14 shrink-0 rounded-xl bg-[linear-gradient(135deg,#3b3256,#c27a5a)] bg-cover bg-center"
          style={active && m.track?.artwork ? { backgroundImage: `url(${m.track.artwork})` } : undefined}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          <p className="truncate text-xs text-muted-foreground">{artist}</p>
        </div>
        <IconButton label="上一首" icon={<SkipBack className="size-[18px]" />} onClick={m.prev} disabled={!active} />
        <Button variant="primary" size="icon" aria-label={active && m.playing ? "暫停" : "播放"} onClick={() => void press()} className="shrink-0">
          {active && m.playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
        </Button>
        <IconButton label="下一首" icon={<SkipForward className="size-[18px]" />} onClick={m.next} disabled={!active} />
      </div>
      <SegmentedSelect options={MOODS} value={m.mood} onChange={m.setMood} className="mt-4" />
    </>
  );
}

/* ------------------------------------ stations ----------------------------------- */

function Stations() {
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
            description={on ? (playing ? "播放中" : "已暫停") : "Lofi Girl"}
          />
        );
      })}
    </div>
  );
}

/* -------------------------------------- links ------------------------------------ */

const PLATFORMS: LinkPlatform[] = ["youtube", "spotify", "soundcloud", "apple", "netease"];

function Links() {
  const recent = useMusic((s) => s.recentLinks);
  const source = useMusic((s) => s.source);
  const link = useMusic((s) => s.link);
  const spotifyUrl = useMusic((s) => s.spotifyUrl);
  const [url, setUrl] = useState("");
  const parsed = parseMusicLink(url);
  const current = source === "link" ? link : source === "spotify" ? parseMusicLink(spotifyUrl)?.url : null;

  const play = async (u: string) => {
    const ok = await useMusic.getState().playLink(u);
    if (!ok) toast.error("認不得這個連結", "支援 YouTube、YouTube Music、Spotify、SoundCloud、Apple Music、網易雲音樂。");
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
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="貼上歌曲、歌單或影片連結" aria-label="音樂連結" />
        <Button type="submit" variant="primary" disabled={!url.trim()}>
          播放
        </Button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">
        {url.trim()
          ? parsed
            ? `${PLATFORM_NAME[parsed.platform]}：會用 ${PLATFORM_NAME[parsed.platform]} 自己的播放器播放`
            : "認不得這個連結"
          : `支援 ${PLATFORMS.map((p) => PLATFORM_NAME[p]).join("、")}、YouTube Music`}
      </p>

      {recent.length > 0 && (
        <ul className="mt-4 space-y-1">
          {recent.map((r) => (
            <RecentLink key={r.url} r={r} on={current === r.url} onPlay={() => void play(r.url)} />
          ))}
        </ul>
      )}
      <SpotifyAccount />
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Spotify、Apple Music 的嵌入播放器在多數瀏覽器只能試聽 30 秒（瀏覽器擋了它們的登入狀態）。網易雲的 VIP 歌曲無法外部播放。
      </p>
    </div>
  );
}

/** Full Spotify playback: sign in once (Premium), Nook becomes a Spotify device. */
function SpotifyAccount() {
  const [, refresh] = useState(0);
  const [id, setId] = useState("");
  const signedIn = typeof window !== "undefined" && spotifySignedIn();
  const clientId = typeof window !== "undefined" ? spotifyClientId() : null;
  return (
    <section className="mt-4 rounded-2xl border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">Spotify 完整播放</p>
          <p className="text-xs text-muted-foreground">{signedIn ? "已登入：貼上的 Spotify 連結會在 Nook 裡完整播放" : "登入後不再只有 30 秒試聽（需要 Premium）"}</p>
        </div>
        {signedIn ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              disconnectSpotify();
              spotifySignOut();
              refresh((n) => n + 1);
            }}
          >
            登出
          </Button>
        ) : clientId ? (
          <Button size="sm" variant="secondary" onClick={() => void startSpotifyLogin().catch((e: Error) => toast.error("沒辦法用 Spotify 登入", e.message))}>
            用 Spotify 登入
          </Button>
        ) : null}
      </div>
      {!signedIn && clientId && <LoginPlaceNote />}
      {!signedIn && !clientId && (
        <form
          className="mt-3 space-y-2 text-xs text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            if (setOwnClientId(id)) {
              toast.success("已儲存 Client ID");
              refresh((n) => n + 1);
            } else toast.error("Client ID 是 32 個英數字");
          }}
        >
          <p className="leading-relaxed">
            這個網站還沒設定 Spotify 應用程式。你可以用自己的：到 developer.spotify.com/dashboard 建立 App，勾選 Web API 與 Web Playback SDK，Redirect URI 填
            <code className="mx-1 rounded bg-foreground/10 px-1 py-0.5 text-foreground">{typeof window !== "undefined" ? redirectUri().replace("//localhost", "//127.0.0.1") : "/spotify-callback"}</code>
            ，再把 Client ID 貼在這裡。
          </p>
          <div className="flex gap-2">
            <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Spotify Client ID" aria-label="Spotify Client ID" />
            <Button type="submit" variant="secondary" disabled={id.trim().length < 32}>
              儲存
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Say up front when this address can't sign in to Spotify (LAN http). */
function LoginPlaceNote() {
  const place = typeof window !== "undefined" ? spotifyLoginPlace() : { ok: true as const };
  if (place.ok || place.hop) return null;
  return <p className="mt-2 text-xs leading-relaxed text-warning">{place.why}</p>;
}

function RecentLink({ r, on, onPlay }: { r: { url: string; platform: LinkPlatform; title?: string }; on: boolean; onPlay: () => void }) {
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
        <span
          className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-foreground/10 bg-cover bg-center"
          style={meta?.thumbnail ? { backgroundImage: `url(${meta.thumbnail})` } : undefined}
        >
          {!meta?.thumbnail && <Link2 className="size-4 text-muted-foreground" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{title}</span>
          <span className="block text-xs text-muted-foreground">
            {PLATFORM_NAME[r.platform]}
            {on && " · 播放中"}
          </span>
        </span>
      </Button>
      <IconButton
        label="從清單移除"
        icon={<X />}
        className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        onClick={() => useMusic.getState().forgetLink(r.url)}
      />
    </li>
  );
}

/* ------------------------------------- volume ------------------------------------ */

function Volume() {
  const source = useMusic((s) => s.source);
  const link = useMusic((s) => s.link);
  const volume = useMusic((s) => s.volume);
  const notice = useMusic((s) => s.notice);
  const p = source === "link" ? parseMusicLink(link)?.platform : null;
  // Spotify, Apple Music and NetEase players set their own volume
  const ours = source !== "spotify" && (source !== "link" || p === "youtube" || p === "soundcloud");
  return (
    <>
      {ours && (
        <div className="mt-4 grid grid-cols-[5rem_1fr_2rem] items-center gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>音量</span>
          <Slider label="音樂音量" value={[Math.round(volume * 100)]} max={100} onValueChange={([v]) => useMusic.getState().setVolume(v / 100)} />
          <span className="text-right tabular-nums">{Math.round(volume * 100)}</span>
        </div>
      )}
      {notice && <p className="mt-3 text-xs text-warning">{notice}</p>}
    </>
  );
}
