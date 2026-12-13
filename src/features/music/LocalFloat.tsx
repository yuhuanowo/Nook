"use client";

import { useState } from "react";
import { Maximize2, Pause, Play, SkipForward, X } from "lucide-react";
import { Toolbar, ToolbarItem } from "@yuhuanowo/yunui";
import { useMusic } from "@/engines/music";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { MiniPlayer } from "./MiniPlayer";
import { MusicBars } from "./MusicBars";
import { useTranslations } from "next-intl";

/**
 * The floating player for music Nook makes itself (generated, own library):
 * live level bars, the song's name, play / next, open the music panel. Closing
 * it pauses; it comes back the next time music plays.
 */
export function LocalFloat() {
  const tt = useTranslations("music");
  const source = useMusic((s) => s.source);
  const playing = useMusic((s) => s.playing);
  const track = useMusic((s) => s.track);
  const style = useRoomPrefs((s) => s.playerStyle);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const local = source === "generative" || source === "library";
  // playing again after closing brings it back
  if (playing && closedFor) setClosedFor(null);
  if (!local || !track || closedFor === source) return null;
  const m = useMusic.getState();
  const close = () => {
    m.pause();
    setClosedFor(source);
  };
  if (style !== "pill")
    return (
      <div className="nook-ui nook-float nook-swap pointer-events-auto absolute bottom-[calc(var(--edge)+44px)] left-[var(--edge)] max-sm:bottom-[66px] max-sm:left-1/2">
        <MiniPlayer style={style} onExpand={() => useRoomUi.getState().openPanel("music")} expandLabel={tt("panel")} onClose={close} />
      </div>
    );
  return (
    <div className="nook-ui nook-float nook-swap pointer-events-auto absolute bottom-[calc(var(--edge)+44px)] left-[var(--edge)] max-sm:bottom-[66px] max-sm:left-1/2">
      <Toolbar label={tt("playing")} className="max-w-[calc(100vw-32px)] pl-1">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#3b3256,#c27a5a)] bg-cover bg-center p-2 text-white"
          style={track.artwork ? { backgroundImage: `url(${track.artwork})` } : undefined}
        >
          <MusicBars count={4} playing={playing} className="h-4 w-5 drop-shadow-[0_1px_2px_rgb(0_0_0/0.5)]" />
        </span>
        <span className="mr-1 ml-2.5 min-w-0 max-w-44">
          <span className="block truncate text-sm font-medium">{track.title}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{track.artist}</span>
        </span>
        <ToolbarItem label={playing ? tt("pause") : tt("play")} icon={playing ? <Pause /> : <Play />} onClick={() => void m.toggle()} />
        <ToolbarItem label={tt("next")} icon={<SkipForward />} onClick={m.next} className="max-sm:hidden" />
        <ToolbarItem label={tt("panel")} icon={<Maximize2 />} onClick={() => useRoomUi.getState().openPanel("music")} className="max-sm:hidden" />
        <ToolbarItem label={tt("close")} icon={<X />} onClick={close} />
      </Toolbar>
    </div>
  );
}
