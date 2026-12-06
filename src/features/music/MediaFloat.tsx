"use client";

import { useState } from "react";
import { ChevronDown, ExternalLink, Pause, Play, SkipForward, X } from "lucide-react";
import { Button, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { useMusic } from "@/engines/music";
import { PLATFORM_NAME, parseMusicLink } from "@/engines/music/sources/links";
import { YOUTUBE_STATIONS } from "@/engines/music/sources/youtube-stations";

/*
 * The visible home of YouTube / SoundCloud / Apple Music / NetEase players.
 * One container changes shape (pill ↔ card) around a single stable slot, so
 * the provider's iframe is never moved or reloaded. Collapsed, the live player
 * itself is the pill's thumbnail — still on screen, as their terms require.
 */
export function MediaFloat() {
  const source = useMusic((s) => s.source);
  const link = useMusic((s) => s.link);
  const station = useMusic((s) => s.youtubeStation);
  const playing = useMusic((s) => s.playing);
  const track = useMusic((s) => s.track);
  const parsed = source === "link" ? parseMusicLink(link) : null;
  const key = source === "link" ? link : "station";
  // a pasted Apple Music / NetEase player has to be pressed inside: a new one opens big
  const openBig = !!parsed && parsed.platform !== "youtube" && parsed.platform !== "soundcloud";
  const [view, setView] = useState({ key, expanded: openBig });
  if (view.key !== key) setView({ key, expanded: openBig });
  const expanded = view.expanded;
  const setExpanded = (e: boolean) => setView({ key, expanded: e });

  if (source !== "youtube" && source !== "link") return null;
  if (source === "link" && !parsed) return null;

  const platform = parsed?.platform ?? "youtube";
  const controllable = platform === "youtube" || platform === "soundcloud";
  const st = YOUTUBE_STATIONS.find((s) => s.id === station);
  const title = track?.title && track.title !== PLATFORM_NAME[platform] ? track.title : source === "youtube" ? (st?.name ?? "Lofi Girl") : PLATFORM_NAME[platform];
  const frameH = platform === "youtube" ? 200 : parsed!.height;
  const m = useMusic.getState();

  return (
    <div className="nook-ui nook-float pointer-events-auto absolute bottom-[calc(var(--edge)+44px)] left-[var(--edge)] max-sm:bottom-[66px] max-sm:left-1/2 max-sm:-translate-x-1/2">
      <div
        className={cn(
          "nook-media border border-border bg-background/80 shadow-md backdrop-blur-xl",
          expanded ? "flex w-[min(356px,calc(100vw-32px))] flex-col overflow-hidden rounded-3xl" : "flex h-11 max-w-[calc(100vw-32px)] items-center rounded-full pr-1 pl-1",
        )}
      >
        {expanded && (
          <div className="flex h-11 items-center gap-1 pr-1 pl-4">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
            {track?.url && (
              <a href={track.url} target="_blank" rel="noreferrer" className="inline-flex" aria-label={`在 ${PLATFORM_NAME[platform]} 開啟`}>
                <ToolbarItem label={`在 ${PLATFORM_NAME[platform]} 開啟`} icon={<ExternalLink />} />
              </a>
            )}
            <ToolbarItem label="縮小" icon={<ChevronDown />} onClick={() => setExpanded(false)} />
            <ToolbarItem label="關閉" icon={<X />} onClick={() => void m.setSource("generative")} />
          </div>
        )}
        {/* the one slot every provider player mounts into; only its size changes */}
        <div
          className={cn("relative shrink-0 overflow-hidden transition-[width,height,border-radius] duration-300", expanded ? "w-full" : "h-9 w-16 rounded-full")}
          style={expanded ? { height: frameH } : undefined}
        >
          <div id="nook-media-slot" className={cn("absolute inset-0 [&_.nook-media-frame]:h-full [&_.nook-media-frame]:w-full", !expanded && "pointer-events-none")} />
          {!expanded && (
            <Button variant="ghost" aria-label="展開播放器" onClick={() => setExpanded(true)} className="absolute inset-0 h-full w-full rounded-full p-0 hover:bg-foreground/10" />
          )}
        </div>
        {!expanded && (
          <>
            <span className="mr-1 ml-2.5 max-w-40 truncate text-sm font-medium">{title}</span>
            {controllable && (
              <ToolbarItem label={playing ? "暫停" : "播放"} icon={playing ? <Pause /> : <Play />} onClick={() => void m.toggle()} />
            )}
            {controllable && (source === "youtube" || parsed?.youtube?.listId || platform === "soundcloud") && (
              <ToolbarItem label={source === "youtube" ? "下一台" : "下一首"} icon={<SkipForward />} onClick={m.next} className="max-sm:hidden" />
            )}
            <ToolbarItem label="關閉" icon={<X />} onClick={() => void m.setSource("generative")} />
          </>
        )}
      </div>
    </div>
  );
}
