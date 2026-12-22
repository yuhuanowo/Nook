"use client";

import { tr } from "@/i18n/translator";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getMusicBus } from "./audio";
import { createGenerative } from "./sources/generative";
import { createLibrary, loadManifest } from "./sources/library";
import { parseSpotifyUrl, SpotifySource } from "./sources/spotify";
import { YouTubeSource } from "./sources/youtube";
import { EmbedSource } from "./sources/embed";
import { parseMusicLink, type LinkPlatform } from "./sources/links";
import { DEFAULT_STATION_ID, YOUTUBE_STATIONS } from "./sources/youtube-stations";
import type { Mood, MusicSource, SourceEnv, SourceId, Track } from "./types";

interface MusicState {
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
  /** persisted pasted link for the "link" source (YouTube, SoundCloud, Apple Music, NetEase) */
  link: string;
  /** links played before, newest first (max 8) */
  recentLinks: { url: string; platform: LinkPlatform; title?: string }[];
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
  /** play any supported music link (Spotify goes to the Spotify player); false when unrecognised */
  playLink: (url: string) => Promise<boolean>;
  forgetLink: (url: string) => void;
  nameLink: (url: string, title: string) => void;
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
    case "link": {
      const l = parseMusicLink(get().link);
      if (l?.platform === "youtube" && l.youtube)
        return new YouTubeSource(
          () => get().youtubeStation,
          () => {},
          { ...l.youtube, url: l.url },
        );
      if (!l || l.platform === "spotify") throw new Error("bad-link");
      return new EmbedSource(l);
    }
  }
}

function ensureSource(get: () => MusicState, set: (p: Partial<MusicState>) => void) {
  const id = get().source;
  if (current?.id === id) return current.src;
  disposeCurrent();
  const src = build(id, get, set);
  src.setVolume(get().volume);
  src.setMood?.(get().mood);
  const off = [src.onTrack((track) => set({ track })), src.onPlaying((playing) => set({ playing }))];
  current = { id, src, off };
  return src;
}

/** the error codes the sources throw, shown as their catalogue text (errors.<code>) */
const ERR_CODES: readonly string[] = ["audio-locked", "empty-library", "bad-spotify-url", "youtube-api-blocked", "soundcloud-api-blocked", "bad-link"];
const errorText = (code: string) => (ERR_CODES.includes(code) ? tr("music")(`errors.${code}` as "errors.bad-link") : tr("music")("unplayable"));

/** Spotify plays in its own player, outside `current`: choosing something else must stop it, or both are heard. */
function leaveSpotify(from: string) {
  if (from === "spotify") void import("@/features/music/spotify-sdk").then((m) => m.sdk$.pause());
}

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
          const msg = errorText((e as Error).message);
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
        link: "",
        recentLinks: [],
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
          if (!["generative", "library", "youtube", "spotify", "link"].includes(s)) return { source: get().source, message: null };
          const wasPlaying = get().playing;
          let target = s;
          let message: string | null = null;
          if (s === "library") {
            const tracks = await loadManifest();
            if (!tracks.length) {
              target = "generative";
              message = tr("music")("errors.empty-library");
            }
          }
          if (target === get().source && current?.id === target) {
            set({ notice: message });
            return { source: target, message };
          }
          if (target !== "spotify") leaveSpotify(get().source);
          disposeCurrent();
          set({
            source: target,
            track: target === "spotify" ? { title: tr("music")("engine.spotifyPlayer"), artist: tr("music")("engine.pasteToPlay") } : null,
            playing: false,
            notice: message,
          });
          if ((wasPlaying && target !== "spotify") || target === "link") {
            // links: mount the provider's player right away so it's visible to press play in
            if (target === "link" && !parseMusicLink(get().link)) return { source: target, message };
            await doPlay();
          }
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
        playLink: async (input) => {
          const l = parseMusicLink(input);
          if (!l) return false;
          const recentLinks = [{ url: l.url, platform: l.platform, title: get().recentLinks.find((r) => r.url === l.url)?.title }, ...get().recentLinks.filter((r) => r.url !== l.url)].slice(0, 8);
          set({ recentLinks });
          if (l.platform === "spotify") {
            get().setSpotifyUrl(l.url);
            await get().setSource("spotify");
            // signed in with Spotify: start the list right away, no extra press on the card
            const sp = parseSpotifyUrl(l.url);
            if (sp && typeof localStorage !== "undefined" && localStorage.getItem("nook.spotify.tokens"))
              void import("@/features/music/spotify-sdk").then((m) => m.playSpotify(sp.kind, sp.id, get().volume));
            return true;
          }
          leaveSpotify(get().source);
          disposeCurrent();
          set({ link: l.url, source: "link", playing: false, track: null, notice: null });
          await doPlay();
          return true;
        },
        forgetLink: (url) => set({ recentLinks: get().recentLinks.filter((r) => r.url !== url) }),
        nameLink: (url, title) => set({ recentLinks: get().recentLinks.map((r) => (r.url === url && !r.title ? { ...r, title } : r)) }),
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
      // older saves (no version yet) keep what still fits; missing fields come from the defaults
      migrate: (old) => old as never,
      partialize: (s) => ({
        source: s.source,
        volume: s.volume,
        mood: s.mood,
        youtubeStation: s.youtubeStation,
        spotifyUrl: s.spotifyUrl,
        link: s.link,
        recentLinks: s.recentLinks,
      }),
    },
  ),
);

export { YOUTUBE_STATIONS };

// dev-only handle for automated checks
if (typeof window !== "undefined" && (process.env.NODE_ENV !== "production" || process.env.NOOK_E2E === "1")) (window as unknown as { __nookMusic: typeof useMusic }).__nookMusic = useMusic;
