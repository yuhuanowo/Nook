"use client";

import { useEffect, useState } from "react";
import { loadManifest } from "@/engines/music/sources/library";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Button, IconButton, Input, SegmentedSelect, Slider, toast } from "@yuhuanowo/yunui";
import { PanelHeader } from "./PanelHeader";
import { YOUTUBE_STATIONS, useMusic, type Mood, type SourceId } from "@/engines/music";

const SOURCES: { value: SourceId; label: string }[] = [
  { value: "generative", label: "即時生成" },
  { value: "library", label: "曲庫" },
  { value: "youtube", label: "電台" },
  { value: "spotify", label: "Spotify" },
];
const MOODS: { value: Mood; label: string }[] = [
  { value: "chill", label: "放鬆" },
  { value: "jazzy", label: "爵士" },
  { value: "sleepy", label: "慵懶" },
];
const SUB: Record<SourceId, string> = {
  generative: "即時生成的 lofi，不會重複",
  library: "自架授權曲庫",
  youtube: "YouTube 直播電台",
  spotify: "需要登入 Spotify 才能聽完整首",
};

export function MusicPanel() {
  const m = useMusic();
  const [url, setUrl] = useState(m.spotifyUrl);
  // the self-hosted library only shows up once it actually has tracks
  const [hasLibrary, setHasLibrary] = useState(false);
  useEffect(() => {
    void loadManifest().then((l) => setHasLibrary(l.length > 0), () => {});
  }, []);
  const sources = SOURCES.filter((x) => x.value !== "library" || hasLibrary || m.source === "library");

  const report = (msg: string | null) => msg && toast.info(msg);
  const station = YOUTUBE_STATIONS.find((s) => s.id === m.youtubeStation);
  const title = m.source === "youtube" ? (station?.name ?? "Lofi Girl") : (m.track?.title ?? (m.source === "generative" ? "生成音樂" : "尚未播放"));
  const artist = m.source === "youtube" ? "Lofi Girl" : (m.track?.artist ?? SUB[m.source]);

  return (
    <div>
      <PanelHeader title="音樂" meta={SUB[m.source]} />
      <SegmentedSelect
        options={sources}
        value={m.source}
        onChange={(s) => void m.setSource(s).then((r) => report(r.message))}
        className="mb-4"
      />

      {m.source === "spotify" ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (m.setSpotifyUrl(url)) toast.success("已載入 Spotify 播放清單");
            else toast.error("這不是 Spotify 分享連結");
          }}
        >
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="貼上 Spotify 歌單或專輯連結" aria-label="Spotify 連結" />
          <Button type="submit" variant="secondary">
            載入
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-3.5">
          <div
            className="size-14 shrink-0 rounded-lg bg-[linear-gradient(135deg,#3b3256,#c27a5a)] bg-cover bg-center"
            style={m.track?.artwork ? { backgroundImage: `url(${m.track.artwork})` } : undefined}
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{artist}</p>
          </div>
          <IconButton label="上一首" icon={<SkipBack className="size-[18px]" />} onClick={m.prev} />
          <Button
            variant="primary"
            size="icon"
            aria-label={m.playing ? "暫停" : "播放"}
            onClick={() => void m.toggle().then(report)}
            className="shrink-0"
          >
            {m.playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
          </Button>
          <IconButton label="下一首" icon={<SkipForward className="size-[18px]" />} onClick={m.next} />
        </div>
      )}

      {m.source === "youtube" && (
        <SegmentedSelect
          options={YOUTUBE_STATIONS.map((st) => ({ value: st.id, label: st.name.replace("Lofi Girl · ", "") }))}
          value={m.youtubeStation}
          onChange={m.setYoutubeStation}
          className="mt-4"
        />
      )}
      {(m.source === "generative" || m.source === "library") && (
        <SegmentedSelect options={MOODS} value={m.mood} onChange={m.setMood} className="mt-4" />
      )}

      {m.source !== "spotify" && (
        <div className="mt-4 grid grid-cols-[5rem_1fr_2rem] items-center gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>音量</span>
          <Slider label="音樂音量" value={[Math.round(m.volume * 100)]} max={100} onValueChange={([v]) => m.setVolume(v / 100)} />
          <span className="text-right tabular-nums">{Math.round(m.volume * 100)}</span>
        </div>
      )}
      {m.notice && <p className="mt-3 text-xs text-warning">{m.notice}</p>}
    </div>
  );
}
