"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";
import { useBridge } from "@/engines/bridge/store";
import { useMusic } from "@/engines/music";
import { setSound } from "./actions";

/**
 * Sleep timer (moodist): after N minutes the sounds and music fade out over a
 * few seconds and stop, then the volume is put back for next time.
 */
export const useSleepTimer = create<{ endsAt: number | null; start: (min: number) => void; cancel: () => void }>()((set) => ({
  endsAt: null,
  start: (min) => {
    set({ endsAt: Date.now() + min * 60_000 });
    toast.info(tr("mixer")("sleepIn", { n: min }));
  },
  cancel: () => set({ endsAt: null }),
}));

const FADE_MS = 8000;

/** Mount once in the room. */
export function useSleepTimerRunner() {
  const endsAt = useSleepTimer((s) => s.endsAt);
  useEffect(() => {
    if (!endsAt) return;
    let fade = 0;
    let restore: (() => void) | null = null;
    const wait = window.setTimeout(
      () => {
        const b = useBridge.getState();
        const start = b.masterVolume;
        const music = useMusic.getState();
        const musicStart = music.volume;
        const t0 = performance.now();
        // restore levels so the next session doesn't start silent (also when it is cancelled during the fade)
        restore = () => {
          restore = null;
          useBridge.getState().setMasterVolume(start);
          useMusic.getState().setVolume(musicStart);
        };
        fade = window.setInterval(() => {
          const k = Math.max(0, 1 - (performance.now() - t0) / FADE_MS);
          useBridge.getState().setMasterVolume(start * k);
          useMusic.getState().setVolume(musicStart * k);
          if (k > 0) return;
          window.clearInterval(fade);
          setSound(false);
          useMusic.getState().pause();
          // Spotify plays in its own player: stopped before the volume goes back, or it came back at full volume
          if (useMusic.getState().source === "spotify") void import("@/features/music/spotify-sdk").then((m) => m.sdk$.pause());
          restore?.();
          useSleepTimer.getState().cancel();
        }, 100);
      },
      Math.max(0, endsAt - Date.now()),
    );
    return () => {
      window.clearTimeout(wait);
      window.clearInterval(fade);
      restore?.();
    };
  }, [endsAt]);
}
