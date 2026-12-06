"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getMusicBus } from "./audio";
import { createGenerative } from "./sources/generative";
import { createLibrary, loadManifest } from "./sources/library";
import { parseSpotifyUrl, SpotifySource } from "./sources/spotify";
import { YouTubeSource } from "./sources/youtube";
import { DEFAULT_STATION_ID, YOUTUBE_STATIONS } from "./sources/youtube-stations";
import type { Mood, MusicSource, SourceEnv, SourceId, Track } from "./types";

export interface MusicState {
  source: SourceId;
  playing: boolean;
  /** 0..1, persisted */
  volume: number;
  track: Track | null;
  mood: Mood;
  /** persisted YouTube station id (see sources/youtube-stations.ts) */
  youtubeStation: string;
  /** persisted pasted Spotify share URL */
  spotifyUrl: string;
  /** last user-facing error/notice (zh-TW), cleared on next successful action */
  notice: string | null;

  /** resolves with a message to toast when something failed / fell back, else null */
  play: () => Promise<string | null>;
  pause: () => void;
  toggle: () => Promise<string | null>;
  next: () => void;
  prev: () => void;
  /** may fall back (e.g. empty library -> generative); the returned message is for a toast */
  setSource: (s: SourceId) => Promise<{ source: SourceId; message: string | null }>;
  setVolume: (v: number) => void;
  setMood: (m: Mood) => void;
  setYoutubeStation: (id: string) => void;
  /** returns false when the URL isn't a Spotify share link */
  setSpotifyUrl: (url: string) => boolean;
}

const env: SourceEnv = { getBus: getMusicBus };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/* single live source instance, created lazily so SSR import is inert */
let current: { id: SourceId; src: MusicSource; off: (() => void)[] } | null = null;

function disposeCurrent() {
  if (!current) return;
  current.off.forEach((f) => f());
  current.src.dispose();
  current = null;
}

function build(id: SourceId, get: () => MusicState, set: (p: Partial<MusicState>) => void): MusicSource {
  switch (id) {
    case "generative":
      return createGenerative(env);
    case "library":
      return createLibrary(env, get().mood);
    case "youtube":
      return new YouTubeSource(
        () => get().youtubeStation,
        (youtubeStation) => set({ youtubeStation }),
      );
    case "spotify":
      return new SpotifySource(() => get().spotifyUrl);
  }
}

function ensureSource(get: () => MusicState, set: (p: Partial<MusicState>) => void) {
  const id = get().source;
  if (current?.id === id) return current.src;
  disposeCurrent();
  const src = build(id, get, set);
  src.setVolume(get().volume);
  src.setMood?.(get().mood);
  const off = [
    src.onTrack((track) => set({ track })),
    src.onPlaying((playing) => set({ playing })),
  ];
  current = { id, src, off };
  return src;
}

const ERR: Record<string, string> = {
  "audio-locked": "瀏覽器尚未允許播放聲音，請再按一次播放",
  "empty-library": "曲庫目前沒有曲目，已改用生成音樂",
  "bad-spotify-url": "請先貼上有效的 Spotify 分享連結",
  "youtube-api-blocked": "無法載入 YouTube 播放器（可能被擋或離線）",
};

export const useMusic = create<MusicState>()(
  persist(
    (set, get) => {
      const patch = (p: Partial<MusicState>) => set(p);

      const doPlay = async (): Promise<string | null> => {
        // MUST stay the first thing: starts audio unlock synchronously inside the user gesture
        void getMusicBus();
        try {
          const src = ensureSource(get, patch);
          set({ playing: true, notice: null });
          await src.play();
          return null;
        } catch (e) {
          console.error("[nook] music play failed", e);
          const msg = ERR[(e as Error).message] ?? "音樂無法播放";
          if ((e as Error).message === "empty-library") {
            await get().setSource("generative");
            return get().notice;
          }
          set({ playing: false, notice: msg });
          return msg;
        }
      };

      return {
        source: "generative",
        playing: false,
        volume: 0.6,
        track: null,
        mood: "chill",
        youtubeStation: DEFAULT_STATION_ID,
        spotifyUrl: "",
        notice: null,

        play: doPlay,
        pause: () => {
          current?.src.pause();
          set({ playing: false });
        },
        toggle: () => {
          if (get().playing) {
            get().pause();
            return Promise.resolve(null);
          }
          return doPlay();
        },
        next: () => current?.src.next(),
        prev: () => current?.src.prev(),

        setSource: async (s) => {
          if (!["generative", "library", "youtube", "spotify"].includes(s)) return { source: get().source, message: null };
          const wasPlaying = get().playing;
          let target = s;
          let message: string | null = null;
          if (s === "library") {
            const tracks = await loadManifest();
            if (!tracks.length) {
              target = "generative";
              message = ERR["empty-library"];
            }
          }
          if (target === get().source && current?.id === target) {
            set({ notice: message });
            return { source: target, message };
          }
          disposeCurrent();
          set({
            source: target,
            track: target === "spotify" ? { title: "Spotify 播放器", artist: "貼上連結後在嵌入視窗播放" } : null,
            playing: false,
            notice: message,
          });
          if (wasPlaying && target !== "spotify") await doPlay();
          return { source: target, message };
        },

        setVolume: (v) => {
          const volume = clamp01(v);
          set({ volume });
          current?.src.setVolume(volume);
        },
        setMood: (mood) => {
          set({ mood });
          current?.src.setMood?.(mood);
        },
        setYoutubeStation: (youtubeStation) => {
          if (!YOUTUBE_STATIONS.some((s) => s.id === youtubeStation)) return;
          set({ youtubeStation });
          if (current?.src instanceof YouTubeSource) current.src.switchStation();
        },
        setSpotifyUrl: (spotifyUrl) => {
          const ok = !!parseSpotifyUrl(spotifyUrl);
          if (ok) set({ spotifyUrl: spotifyUrl.trim(), notice: null });
          return ok;
        },
      };
    },
    {
      name: "nook-music",
      version: 1,
      partialize: (s) => ({
        source: s.source,
        volume: s.volume,
        mood: s.mood,
        youtubeStation: s.youtubeStation,
        spotifyUrl: s.spotifyUrl,
      }),
    },
  ),
);

/** Embed URL for the Spotify iframe (render it visibly when source === "spotify"). */
export function getSpotifyEmbedUrl(state: Pick<MusicState, "spotifyUrl">): string | null {
  return parseSpotifyUrl(state.spotifyUrl)?.embedUrl ?? null;
}

export { YOUTUBE_STATIONS };
export type { Mood, SourceId, Track };

// dev-only handle for automated checks
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __nookMusic: typeof useMusic }).__nookMusic = useMusic;
