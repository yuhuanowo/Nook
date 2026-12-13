"use client";

import { useState } from "react";
import { ChevronDown, ExternalLink, Maximize2, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward, X } from "lucide-react";
import { Button, Slider, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { useYouTubeState, youtube$ } from "@/engines/music/sources/youtube";
import { VolumeRow } from "./VolumeRow";
import { useRoomPrefs } from "@/features/room/store";
import { useFoldOnPanel, usePlayerOpen } from "./usePlayerOpen";
import { CardCover } from "./CoverBackdrop";
import { useMusic } from "@/engines/music";
import { useTranslations } from "next-intl";
import { platformName, parseMusicLink } from "@/engines/music/sources/links";
import { YOUTUBE_STATIONS } from "@/engines/music/sources/youtube-stations";

/*
 * The visible home of YouTube / SoundCloud / Apple Music / NetEase players.
 * One container changes shape (pill ↔ card) around a single stable slot, so
 * the provider's iframe is never moved or reloaded. Collapsed, the live player
 * itself is the pill's thumbnail — still on screen, as their terms require.
 */
export function MediaFloat() {
  const tt = useTranslations("music");
  const source = useMusic((s) => s.source);
  const link = useMusic((s) => s.link);
  const station = useMusic((s) => s.youtubeStation);
  const playing = useMusic((s) => s.playing);
  const track = useMusic((s) => s.track);
  const parsed = source === "link" ? parseMusicLink(link) : null;
  const key = source === "link" ? link : "station";
  // a pasted Apple Music / NetEase player has to be pressed inside: a new one opens big
  const openBig = !!parsed && parsed.platform !== "youtube" && parsed.platform !== "soundcloud";
  const style = useRoomPrefs((s) => s.playerStyle);
  const [view, setView] = useState({ key, expanded: openBig });
  if (view.key !== key) setView({ key, expanded: openBig });
  const expanded = view.expanded;
  usePlayerOpen(expanded && (source === "youtube" || (source === "link" && !!parsed)));
  useFoldOnPanel(expanded, () => setView({ key, expanded: false }));
  const setExpanded = (e: boolean) => setView({ key, expanded: e });

  if (source !== "youtube" && source !== "link") return null;
  if (source === "link" && !parsed) return null;

  const platform = parsed?.platform ?? "youtube";
  const controllable = platform === "youtube" || platform === "soundcloud";
  const st = YOUTUBE_STATIONS.find((s) => s.id === station);
  // a station shows its own clean name (YouTube's live titles carry emoji and long tails)
  const title = source === "youtube" ? (st?.name.replace("Lofi Girl · ", "") ?? "Lofi Girl") : track?.title && track.title !== platformName(platform) ? track.title : platformName(platform);
  const frameH = platform === "youtube" ? 200 : parsed!.height;
  const m = useMusic.getState();
  // the other shapes only restyle the same tree: the provider's iframe must stay put and on screen
  const shape = expanded ? "pill" : style;

  return (
    <div className="nook-ui nook-float pointer-events-auto absolute bottom-[calc(var(--edge)+44px)] left-[var(--edge)] max-sm:bottom-[66px] max-sm:left-1/2">
      <div
        className={cn(
          "nook-media border border-border bg-background/80 shadow-md backdrop-blur-xl",
          expanded
            ? "relative isolate flex w-[min(356px,calc(100vw-32px))] flex-col overflow-hidden rounded-3xl"
            : shape === "bar"
              ? "relative flex h-12 w-[min(440px,calc(100vw-32px))] items-center rounded-2xl pr-1.5 pl-1.5"
              : shape === "card"
                ? "flex w-[min(300px,calc(100vw-32px))] flex-wrap items-center gap-y-1.5 rounded-3xl p-2.5"
                : shape === "disc"
                  ? "flex h-14 items-center rounded-full pr-1 pl-1"
                  : "flex h-11 max-w-[calc(100vw-32px)] items-center rounded-full pr-1 pl-1",
        )}
      >
        {expanded && <CardCover src={track?.artwork} />}
        {expanded && (
          <div className="relative flex h-11 items-center gap-1 pr-1 pl-4">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
            {track?.url && (
              <a href={track.url} target="_blank" rel="noreferrer" className="inline-flex" aria-label={tt("media.openIn", { platform: platformName(platform) })}>
                <ToolbarItem label={tt("media.openIn", { platform: platformName(platform) })} icon={<ExternalLink />} />
              </a>
            )}
            <ToolbarItem label={tt("media.collapse")} icon={<ChevronDown />} onClick={() => setExpanded(false)} />
            <ToolbarItem label={tt("close")} icon={<X />} onClick={() => void m.setSource("generative")} />
          </div>
        )}
        {/* the one slot every provider player mounts into; only its size changes */}
        <div
          className={cn(
            "relative shrink-0 overflow-hidden transition-[width,height,border-radius] duration-300",
            expanded ? "w-full" : shape === "bar" ? "h-9 w-16 rounded-lg" : shape === "card" ? "h-[72px] w-32 rounded-xl" : shape === "disc" ? "size-12 rounded-full" : "h-9 w-16 rounded-full",
          )}
          style={expanded ? { height: frameH } : undefined}
        >
          <div id="nook-media-slot" className={cn("absolute inset-0 [&_.nook-media-frame]:h-full [&_.nook-media-frame]:w-full", !expanded && "pointer-events-none")} />
          {!expanded && (
            <Button variant="ghost" aria-label={tt("media.expandPlayer")} onClick={() => setExpanded(true)} className="absolute inset-0 h-full w-full rounded-full p-0 hover:bg-foreground/10" />
          )}
        </div>
        {expanded && controllable && <CardControls youtube={platform === "youtube"} station={source === "youtube"} playlist={!!parsed?.youtube?.listId || platform === "soundcloud"} />}
        {!expanded && (
          <>
            {shape !== "disc" && (
              <span className={cn("mr-1 ml-2.5 text-sm font-medium", shape === "pill" ? "max-w-40 truncate" : shape === "card" ? "line-clamp-3 min-w-0 flex-1" : "min-w-0 flex-1 truncate")}>
                {title}
              </span>
            )}
            {shape === "card" && <span className="basis-full" />}
            {shape === "card" && <span className="flex-1" />}
            {controllable && <ToolbarItem label={playing ? tt("pause") : tt("play")} icon={playing ? <Pause /> : <Play />} onClick={() => void m.toggle()} />}
            {controllable && (source === "youtube" || parsed?.youtube?.listId || platform === "soundcloud") && (
              <ToolbarItem label={source === "youtube" ? tt("media.nextStation") : tt("next")} icon={<SkipForward />} onClick={m.next} className="max-sm:hidden" />
            )}
            {/* same order as the other players: play · next · expand · close */}
            <ToolbarItem label={tt("expand")} icon={<Maximize2 />} onClick={() => setExpanded(true)} className="max-sm:hidden" />
            <ToolbarItem label={tt("close")} icon={<X />} onClick={() => void m.setSource("generative")} />
          </>
        )}
      </div>
    </div>
  );
}

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** Under the player: where you are in the video, the transport, the volume. */
function CardControls({ youtube, station, playlist }: { youtube: boolean; station: boolean; playlist: boolean }) {
  const tt = useTranslations("music");
  const playing = useMusic((s) => s.playing);
  const y = useYouTubeState();
  const m = useMusic.getState();
  const canStep = station || playlist;
  const seekable = youtube && !y.live && y.duration > 0;
  return (
    <div className="relative space-y-2.5 px-4 pt-3 pb-3.5">
      {seekable && (
        <div className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
          <span>{mmss(y.position)}</span>
          <Slider size="sm" label={tt("position")} value={[y.position]} max={y.duration} step={1} onValueChange={([v]) => youtube$.seek(v)} />
          <span className="text-right">{mmss(y.duration)}</span>
        </div>
      )}
      <div className="flex items-center justify-between">
        {youtube && playlist ? (
          <ToolbarItem label={y.shuffle ? tt("media.unshuffle") : tt("media.shuffle")} icon={<Shuffle />} pressed={y.shuffle} onClick={youtube$.shuffle} />
        ) : (
          <span className="size-9" />
        )}
        <div className="flex items-center gap-2">
          <ToolbarItem label={station ? tt("media.prevStation") : tt("previous")} icon={<SkipBack />} onClick={m.prev} disabled={!canStep} />
          <Button variant="primary" size="icon" aria-label={playing ? tt("pause") : tt("play")} onClick={() => void m.toggle()}>
            {playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
          </Button>
          <ToolbarItem label={station ? tt("media.nextStation") : tt("next")} icon={<SkipForward />} onClick={m.next} disabled={!canStep} />
        </div>
        {youtube && playlist ? <ToolbarItem label={y.loop ? tt("media.loopOff") : tt("media.loopList")} icon={<Repeat />} pressed={y.loop} onClick={youtube$.loop} /> : <span className="size-9" />}
      </div>
      {youtube && playlist && y.count > 0 && <p className="text-center text-[11px] text-muted-foreground tabular-nums">{tt("media.playlistPos", { n: y.index + 1, total: y.count })}</p>}
      <VolumeRow />
    </div>
  );
}
