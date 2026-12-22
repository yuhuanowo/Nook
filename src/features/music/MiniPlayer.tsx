"use client";

/**
 * The floating player's other shapes (設定 → 外觀 → 音樂播放器): a card with
 * the blurred cover behind it, a wide bar with a progress line, a spinning
 * disc. The pill is each player's own (LocalFloat, SpotifyFloat, MediaFloat).
 * All of them read the same now-playing answer and drive the same controls.
 */
import { useState } from "react";
import { Maximize2, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { IconButton, Progress, Slider, cn, Pressable } from "@yuhuanowo/yunui";
import { useNow } from "@/lib/useNow";
import type { PlayerStyle } from "@/features/room/store";
import { CardCover } from "./CoverBackdrop";
import { MusicBars } from "./MusicBars";
import { playback, playbackProgress, useNowPlayingInfo } from "./nowPlaying";
import { useTranslations } from "next-intl";

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** Where the song is now, refreshed every second (null when the player doesn't say). */
function useProgress() {
  useNow(1000);
  return playbackProgress();
}

const surface = "relative isolate overflow-hidden border border-border bg-background/80 shadow-md backdrop-blur-xl";
const ctl = "size-8 [&_svg]:size-4";

export function MiniPlayer({ style, onExpand, onClose, expandLabel }: { style: Exclude<PlayerStyle, "pill">; onExpand?: () => void; onClose: () => void; expandLabel?: string }) {
  const tt = useTranslations("music");
  const now = useNowPlayingInfo();
  const p = useProgress();
  const [drag, setDrag] = useState<number | null>(null);
  if (!now) return null;
  const at = drag ?? p?.position ?? 0;
  const pct = p ? (at / p.duration) * 100 : 0;
  const playIcon = now.playing ? <Pause className="fill-current" /> : <Play className="fill-current" />;
  const cover = (cls: string) =>
    now.artwork ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={now.artwork} alt="" className={cn("shrink-0 object-cover", cls)} />
    ) : (
      <span className={cn("grid shrink-0 place-items-center bg-muted text-primary", cls)}>
        <MusicBars count={4} playing={now.playing} live={now.local} className="h-4 w-5" />
      </span>
    );

  if (style === "disc") {
    // a record: the cover spins while it plays; a ring shows how far in; tap = play / pause
    const r = 25;
    const c = 2 * Math.PI * r;
    return (
      <div className="group/disc relative size-14">
        <svg viewBox="0 0 56 56" className="pointer-events-none absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="28" cy="28" r={r} fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="3" />
          {p && <circle cx="28" cy="28" r={r} fill="none" stroke="var(--accent-solid-strong)" strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />}
        </svg>
        <Pressable
          aria-label={now.playing ? tt("pauseNamed", { title: now.title }) : tt("playNamed", { title: now.title })}
          title={`${now.title} · ${now.artist}`}
          onClick={() => playback.toggle()}
          className="absolute inset-[5px] overflow-hidden rounded-full shadow-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {cover(cn("size-full rounded-full", now.playing && "animate-[spin_12s_linear_infinite]"))}
          <span className="absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition-opacity group-hover/disc:opacity-100 [&_svg]:size-4">{playIcon}</span>
        </Pressable>
        <span className="absolute -top-1 -right-1 flex gap-0.5 opacity-0 transition-opacity group-focus-within/disc:opacity-100 group-hover/disc:opacity-100 [@media(hover:none)]:opacity-100">
          {onExpand && <IconButton label={expandLabel ?? tt("expand")} icon={<Maximize2 />} onClick={onExpand} className="size-6 rounded-full border border-border bg-background/90 [&_svg]:size-3" />}
          <IconButton label={tt("close")} icon={<X />} onClick={onClose} className="size-6 rounded-full border border-border bg-background/90 [&_svg]:size-3" />
        </span>
      </div>
    );
  }

  if (style === "bar") {
    return (
      <div className={cn(surface, "flex h-12 w-[min(440px,calc(100vw-32px))] items-center gap-2.5 rounded-2xl pr-1.5 pl-1.5")}>
        {cover("size-9 rounded-lg")}
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-medium">{now.title}</span>
          <span className="text-muted-foreground"> · {now.artist}</span>
        </p>
        {p && <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums max-sm:hidden">{mmss(at)}</span>}
        <span className="flex shrink-0 items-center">
          {now.can.prev && <IconButton label={tt("previous")} icon={<SkipBack className="fill-current" />} onClick={() => playback.prev()} className={cn(ctl, "max-sm:hidden")} />}
          <IconButton label={now.playing ? tt("pause") : tt("play")} icon={playIcon} onClick={() => playback.toggle()} className={ctl} />
          {now.can.next && <IconButton label={tt("next")} icon={<SkipForward className="fill-current" />} onClick={() => playback.next()} className={ctl} />}
          {onExpand && <IconButton label={expandLabel ?? tt("expand")} icon={<Maximize2 />} onClick={onExpand} className={cn(ctl, "max-sm:hidden")} />}
          <IconButton label={tt("close")} icon={<X />} onClick={onClose} className={ctl} />
        </span>
        {/* how far in: a hairline along the bottom edge */}
        {p && (
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-foreground/10" aria-hidden>
            <span className="block h-full bg-[var(--accent-solid-strong)] transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} />
          </span>
        )}
      </div>
    );
  }

  // card: the cover big, the names, a scrubber, the transport
  return (
    <div className={cn(surface, "w-[min(300px,calc(100vw-32px))] rounded-3xl p-3")}>
      <CardCover src={now.artwork} />
      <div className="relative flex items-center gap-3">
        {cover("size-14 rounded-xl shadow-sm")}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{now.title}</p>
          <p className="truncate text-xs text-muted-foreground">{now.artist}</p>
          <p className="truncate text-[11px] text-muted-foreground/80">{now.source}</p>
        </div>
        <span className="flex shrink-0 flex-col self-start">
          <IconButton label={tt("close")} icon={<X />} onClick={onClose} className="-mt-1 -mr-1 size-7 [&_svg]:size-3.5" />
        </span>
      </div>
      {p && (
        <div className="relative mt-2.5">
          {now.can.seek ? (
            <Slider
              size="sm"
              label={tt("position")}
              value={[at]}
              max={Math.max(1, p.duration)}
              step={1}
              onValueChange={([v]) => setDrag(v)}
              onValueCommit={([v]) => {
                playback.seek(v);
                setDrag(null);
              }}
            />
          ) : (
            <Progress value={pct} label={tt("progress")} className="mx-1.5 h-1 w-auto bg-border" />
          )}
          <div className="mt-0.5 flex justify-between px-1.5 text-[10px] text-muted-foreground tabular-nums">
            <span>{mmss(at)}</span>
            <span>-{mmss(Math.max(0, p.duration - at))}</span>
          </div>
        </div>
      )}
      <div className="relative mt-1.5 flex items-center justify-center gap-1">
        {now.can.prev && <IconButton label={tt("previous")} icon={<SkipBack className="fill-current" />} onClick={() => playback.prev()} className="size-9 [&_svg]:size-4" />}
        <IconButton label={now.playing ? tt("pause") : tt("play")} icon={playIcon} onClick={() => playback.toggle()} className="size-10 [&_svg]:size-5" />
        {now.can.next && <IconButton label={tt("next")} icon={<SkipForward className="fill-current" />} onClick={() => playback.next()} className="size-9 [&_svg]:size-4" />}
        {onExpand && <IconButton label={expandLabel ?? tt("expand")} icon={<Maximize2 />} onClick={onExpand} className="absolute right-0 size-8 [&_svg]:size-4" />}
      </div>
    </div>
  );
}
