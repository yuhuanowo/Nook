"use client";

import { useState } from "react";
import { Volume1, Volume2, VolumeX } from "lucide-react";
import { Slider, ToolbarItem } from "@yuhuanowo/yunui";
import { useMusic } from "@/engines/music";
import { useTranslations } from "next-intl";
import { useFixedVolume } from "./useFixedVolume";

/** The room's music volume (Spotify follows it); click the speaker to mute and back. */
export function VolumeRow() {
  const tt = useTranslations("music");
  const volume = useMusic((m) => m.volume);
  const fixed = useFixedVolume();
  const [before, setBefore] = useState(0.6);
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-2">
      <ToolbarItem
        label={volume === 0 ? tt("unmute") : tt("mute")}
        icon={<Icon />}
        onClick={() => {
          if (volume > 0) {
            setBefore(volume);
            useMusic.getState().setVolume(0);
          } else useMusic.getState().setVolume(before || 0.6);
        }}
      />
      {fixed ? (
        <span className="flex-1 text-xs text-muted-foreground">{tt("volumeFixed")}</span>
      ) : (
        <>
          <Slider label={tt("volume")} value={[Math.round(volume * 100)]} max={100} step={1} onValueChange={([v]) => useMusic.getState().setVolume(v / 100)} className="flex-1" />
          <span className="w-8 text-right text-[11px] text-muted-foreground tabular-nums">{Math.round(volume * 100)}</span>
        </>
      )}
    </div>
  );
}
