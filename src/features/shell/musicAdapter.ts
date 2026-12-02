"use client";

import { toast } from "sonner";
import { useMusic } from "@/engines/music";

/** Now-playing view of the music engine for the media bar. */
export interface NowPlaying {
  title: string;
  artist: string;
  playing: boolean;
  /** false = controls disabled */
  available: boolean;
  toggle: () => void;
  next: () => void;
  prev: () => void;
}

const notify = (msg: string | null) => {
  if (msg) toast(msg);
};
const toggle = () => void useMusic.getState().toggle().then(notify);
const next = () => useMusic.getState().next();
const prev = () => useMusic.getState().prev();

export function useNowPlaying(): NowPlaying {
  const track = useMusic((s) => s.track);
  const playing = useMusic((s) => s.playing);
  const source = useMusic((s) => s.source);
  return {
    title: track?.title ?? "Nook Radio",
    artist: track?.artist ?? (source === "generative" ? "Nook 生成" : "按下播放"),
    playing,
    available: true,
    toggle,
    next,
    prev,
  };
}
