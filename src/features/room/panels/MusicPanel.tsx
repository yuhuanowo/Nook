"use client";

import { useState } from "react";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Button, IconButton, Input, SegmentedSelect, Slider, cn, toast } from "@yuhuanowo/yunui";
import { BARE } from "../ui";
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
  spotify: "Spotify 嵌入播放器",
};

export function MusicPanel() {
  const m = useMusic();
  const [url, setUrl] = useState(m.spotifyUrl);

  const report = (msg: string | null) => msg && toast.info(msg);
  const station = YOUTUBE_STATIONS.find((s) => s.id === m.youtubeStation);
  const title = m.source === "youtube" ? (station?.name ?? "Lofi Girl") : (m.track?.title ?? (m.source === "generative" ? "生成音樂" : "尚未播放"));
  const artist = m.source === "youtube" ? "Lofi Girl" : (m.track?.artist ?? SUB[m.source]);

  return (
    <div>
      <div className="mb-3.5 flex items-baseline justify-between">
        <h2 className="text-lg font-bold tracking-tight">音樂</h2>
        <span className="text-[13px] text-white/50">{SUB[m.source]}</span>
      </div>
      <SegmentedSelect
        options={SOURCES}
        value={m.source}
        onChange={(s) => void m.setSource(s).then((r) => report(r.message))}
        className="mb-4 w-full"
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
            className="size-16 shrink-0 rounded-xl bg-[linear-gradient(135deg,#3b3256,#c27a5a)] bg-cover bg-center"
            style={m.track?.artwork ? { backgroundImage: `url(${m.track.artwork})` } : undefined}
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold">{title}</p>
            <p className="truncate text-[13px] text-white/50">{artist}</p>
          </div>
          <IconButton label="上一首" icon={<SkipBack className="size-[18px]" />} onClick={m.prev} />
          <Button
            variant="primary"
            size="icon"
            aria-label={m.playing ? "暫停" : "播放"}
            onClick={() => void m.toggle().then(report)}
            className="size-11 shrink-0 rounded-full border-0 bg-white text-neutral-900 hover:bg-white/90 active:scale-95"
          >
            {m.playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
          </Button>
          <IconButton label="下一首" icon={<SkipForward className="size-[18px]" />} onClick={m.next} />
        </div>
      )}

      {m.source === "youtube" && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {YOUTUBE_STATIONS.map((s) => (
            <Button
              key={s.id}
              variant="ghost"
              size="sm"
              aria-pressed={s.id === m.youtubeStation}
              onClick={() => m.setYoutubeStation(s.id)}
              className={cn(BARE, "nook-chip", s.id === m.youtubeStation && "is-on")}
            >
              {s.name.replace("Lofi Girl · ", "")}
            </Button>
          ))}
        </div>
      )}
      {(m.source === "generative" || m.source === "library") && (
        <SegmentedSelect options={MOODS} value={m.mood} onChange={m.setMood} className="mt-4 w-full" />
      )}

      {m.source !== "spotify" && (
        <div className="mt-4 grid grid-cols-[auto_1fr_2.5rem] items-center gap-3 text-sm text-white/70">
          <span>音量</span>
          <Slider label="音樂音量" value={[Math.round(m.volume * 100)]} max={100} onValueChange={([v]) => m.setVolume(v / 100)} />
          <span className="text-right tabular-nums">{Math.round(m.volume * 100)}</span>
        </div>
      )}
      {m.notice && <p className="mt-3 text-[13px] text-amber-200/80">{m.notice}</p>}
    </div>
  );
}
