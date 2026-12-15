"use client";

/**
 * What the system shows as "Now Playing" — macOS Control Center and menu bar,
 * the iPhone / iPad lock screen and Dynamic Island, Android and Windows media
 * flyouts, hardware media keys. One owner for navigator.mediaSession.
 *
 * Third-party players (Spotify, YouTube, SoundCloud) play inside their own
 * iframes, so by default the system shows *their* session ("Spotify Embedded
 * Player", no cover). While one of them plays, Nook keeps a silent track of
 * its own playing in the page: the page's session becomes the active one, and
 * it carries the real title, artist, cover and progress, with play / pause /
 * next / previous wired back to that player.
 */
import { useEffect, useState } from "react";
import { tr } from "@/i18n/translator";
import { useMusic, YOUTUBE_STATIONS } from "@/engines/music";
import { platformName, parseMusicLink } from "@/engines/music/sources/links";
import { useYouTubeState } from "@/engines/music/sources/youtube";
import { useSongClock } from "@/engines/music/sources/generative/songClock";
import { useBridge } from "@/engines/bridge/store";
import { getSpriteScene, isMinimal, sceneName } from "@/engines/scene/sprite/scenes";
import { isGradient } from "@/engines/scene/gradient/presets";
import { formatMs, useTimer } from "@/features/timer/store";
import { PHASE_LABEL } from "@/features/room/copy";
import { useSpotify, spotify } from "./SpotifyFloat";
import { readCurrentPlayback, remote$, sdk$, useSpotifySdk } from "./spotify-sdk";

interface Info {
  title: string;
  artist: string;
  album?: string;
  artwork?: string | null;
  playing: boolean;
  /** an iframe player owns the audio: hold the session with the silent track */
  external: boolean;
  position?: number;
  duration?: number;
}

function current(): Info | null {
  const m = useMusic.getState();
  if (m.source === "spotify") {
    const s = useSpotifySdk.getState();
    if (s.startedKey && s.title) {
      const pos = s.paused ? s.position : s.position + (Date.now() - s.at);
      return { title: s.title, artist: s.artist, album: s.album, artwork: s.cover, playing: !s.paused, external: true, position: pos / 1000, duration: s.duration / 1000 };
    }
    // signed in: what Spotify is actually playing, on any device (your phone, the desktop app…),
    // not the album / playlist link this room last opened
    const r = s.remote;
    if (r?.title) {
      const pos = r.playing ? r.position + (Date.now() - r.at) : r.position;
      const where = r.device && r.device !== "窩 Nook" /* i18n: keep (the device name Nook itself reports) */ ? ` · ${r.device}` : "";
      return { title: r.title, artist: `${r.artist}${where}`, artwork: r.cover, playing: r.playing, external: true, position: pos / 1000, duration: r.duration / 1000 };
    }
    const e = useSpotify.getState();
    if (e.ready) return { title: e.title || "Spotify", artist: "Spotify", artwork: e.cover, playing: !e.paused, external: true, position: e.position / 1000, duration: e.duration / 1000 };
    // Spotify's own embed (its controller couldn't run here): we know what is loaded, not whether it plays
    if (e.plain) return { title: e.title || "Spotify", artist: "Spotify", artwork: e.cover, playing: false, external: true };
    return null;
  }
  if (!m.track) return null;
  if (m.source === "generative") {
    // a generated song has a length too: one pass through its form
    const c = useSongClock.getState();
    const pos = ((c.pausedAt ?? Date.now()) - c.startedAt) / 1000;
    return {
      title: m.track.title,
      artist: m.track.artist,
      album: tr("music")("album"),
      artwork: m.track.artwork,
      playing: m.playing,
      external: false,
      ...(c.length > 0 ? { position: pos, duration: c.length } : {}),
    };
  }
  const external = m.source === "youtube" || m.source === "link";
  const y = useYouTubeState.getState();
  const seekable = external && !y.live && y.duration > 0;
  // a station is shown by its own clean name everywhere (YouTube's live titles carry emoji)
  const station = m.source === "youtube" ? YOUTUBE_STATIONS.find((x) => x.id === m.youtubeStation) : undefined;
  return {
    title: station ? station.name.replace("Lofi Girl · ", "") : m.track.title,
    artist: station ? "Lofi Girl" : m.track.artist,
    artwork: m.track.artwork,
    playing: m.playing,
    external,
    ...(seekable ? { position: y.position, duration: y.duration } : {}),
  };
}

/** No music: the room itself — the timer if it runs, else the scene. */
function roomInfo(): Info {
  const t = useTimer.getState();
  const scene = useBridge.getState().sceneId;
  const place = isMinimal(scene) ? tr("music")("brand") : sceneName(scene);
  if (t.status !== "idle") {
    const left = t.endsAt ? Math.max(0, t.endsAt - Date.now()) : t.remainingMs;
    return {
      title: `${PHASE_LABEL[t.phase]}${t.status === "paused" ? tr("music")("pausedTag") : ""} ${formatMs(left)}`,
      artist: tr("music")("brandPlace", { brand: tr("music")("brand"), place }),
      playing: useBridge.getState().soundOn,
      external: false,
    };
  }
  return { title: place, artist: tr("music")("brand"), artwork: isMinimal(scene) || isGradient(scene) ? null : getSpriteScene(scene).thumb, playing: useBridge.getState().soundOn, external: false };
}

/* ---------------- the silent track that holds the session for iframe players ---------------- */

let silent: HTMLAudioElement | null = null;
function silentWav() {
  // 30 s of silence, 4 kHz mono 8-bit, looped. Safari only lets media that is long
  // enough count as "main content" for Now Playing: a 1 s loop was ignored there,
  // so the iframe's "Spotify Embedded Player" won some of the time.
  const rate = 4000;
  const n = rate * 30;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  w(36, "data");
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}
let claimedFor = "";
function holdSession(on: boolean, key: string) {
  if (on) {
    silent ??= Object.assign(new Audio(silentWav()), { loop: true });
    // the system shows the most recently *started* media: an iframe starting a new
    // track takes the session back, so restart the silent track after it
    if (silent.paused || claimedFor !== key) {
      claimedFor = key;
      silent.pause();
      silent.play().catch(() => {
        claimedFor = ""; // no gesture yet: try again on the next publish
      });
    }
  } else if (silent && !silent.paused) {
    claimedFor = "";
    silent.pause();
  }
}

/* ---------------- publish ---------------- */

let lastKey = "";
let lastPlaying: boolean | null = null;
let lastPos: { pos: number; dur: number; at: number } | null = null;
function publish() {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  const room = roomInfo();
  const music = current();
  // music without a cover (generated) wears the scene's picture
  const info = music ? { ...music, artwork: music.artwork ?? room.artwork } : room;
  // iframe players need the page to hold the session; generated music plays through a
  // MediaStream the system may not count as media, so it holds it the same way
  const key = `${info.title}|${info.artist}|${info.artwork ?? ""}`;
  holdSession(info.playing && (info.external || music !== null), key);
  if (key !== lastKey) {
    lastKey = key;
    try {
      ms.metadata = new MediaMetadata({
        title: info.title,
        artist: info.artist,
        album: info.album ?? tr("music")("brand"),
        artwork: info.artwork
          ? [{ src: new URL(info.artwork, location.href).href, sizes: "512x512" }]
          : [{ src: new URL("/icons/icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }],
      });
    } catch {
      /* MediaMetadata unsupported */
    }
  }
  if (info.playing !== lastPlaying) {
    lastPlaying = info.playing;
    ms.playbackState = info.playing ? "playing" : "paused";
    lastPos = null;
  }
  // the system runs the progress bar by itself: only correct it when it would be off
  // (a seek, a new track, a pause) — not on every player update, which can be many a second
  if (info.duration && info.duration > 0 && info.position !== undefined && "setPositionState" in ms) {
    const now = Date.now();
    const expected = lastPos ? lastPos.pos + (info.playing ? (now - lastPos.at) / 1000 : 0) : NaN;
    if (!lastPos || lastPos.dur !== info.duration || !(Math.abs(expected - info.position) < 1.5)) {
      const position = Math.min(info.duration, Math.max(0, info.position));
      lastPos = { pos: position, dur: info.duration, at: now };
      try {
        ms.setPositionState({ duration: info.duration, position, playbackRate: 1 });
      } catch {}
    }
  } else lastPos = null;
}

/** Store updates can come many times a second (Spotify's embed reports constantly): publish at most once a frame. */
let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    publish();
  });
}

const musicOn = () => current() !== null;

/* ---------------- one answer for every surface (widget, players, the system) ---------------- */

const isSdk = () => useMusic.getState().source === "spotify" && !!useSpotifySdk.getState().startedKey;
/** signed in and Spotify is playing (or paused) somewhere else: the buttons drive that device */
const isRemote = () => useMusic.getState().source === "spotify" && !isSdk() && !!useSpotifySdk.getState().remote?.title;
const isEmbed = () => useMusic.getState().source === "spotify" && !isSdk() && !isRemote();

/** Play / pause / next for whatever is playing — Nook's own music, YouTube, Spotify (SDK or embed). */
export const playback = {
  toggle() {
    if (isSdk()) return sdk$.toggle();
    if (isRemote()) return remote$.toggle();
    if (isEmbed()) return spotify.toggle();
    void useMusic.getState().toggle();
  },
  next() {
    if (isSdk()) return sdk$.next();
    if (isRemote()) return remote$.next();
    useMusic.getState().next();
  },
  prev() {
    if (isSdk()) return sdk$.prev();
    if (isRemote()) return remote$.prev();
    useMusic.getState().prev();
  },
  /** jump to `sec` seconds into the song (where the player allows it) */
  seek(sec: number) {
    if (isSdk()) return sdk$.seek(sec * 1000);
    if (isRemote()) return remote$.seek(sec);
    if (isEmbed()) {
      const p = playbackProgress();
      return spotify.seekBy(sec - (p?.position ?? 0));
    }
    void import("@/engines/music/sources/youtube").then((m) => m.youtube$.seek(sec));
  },
  /** Spotify played here: ♥, shuffle, repeat. like() resolves false when the sign-in lacks the permission. */
  like: () => (isSdk() ? sdk$.like() : Promise.resolve(true)),
  shuffle: () => isSdk() && sdk$.shuffle(),
  repeat: () => isSdk() && sdk$.repeat(),
  /** the Spotify embed can't skip (Spotify doesn't allow it) */
  canNext: () => !isEmbed(),
};

interface NowPlayingInfo {
  title: string;
  artist: string;
  artwork?: string | null;
  playing: boolean;
  /** Nook makes the sound itself (its level bars are real) */
  local: boolean;
  /** where it plays from, in words: "即時生成 · 放鬆", "Lofi Girl 電台", "Spotify · iPhone" */
  source: string;
  /** what the controls can do for this player */
  can: { prev: boolean; next: boolean; seek: boolean; like: boolean; shuffle: boolean };
  /** Spotify (played here): saved to Liked Songs, shuffle, repeat (0 off · 1 list · 2 song) */
  liked?: boolean | null;
  shuffle?: boolean;
  repeat?: 0 | 1 | 2;
}

/** Where the music comes from, in words, and which controls work for it. */
function sourceOf(): Pick<NowPlayingInfo, "source" | "can" | "liked" | "shuffle" | "repeat"> {
  const m = useMusic.getState();
  const none = { prev: false, next: false, seek: false, like: false, shuffle: false };
  if (isSdk()) {
    const s = useSpotifySdk.getState();
    return { source: "Spotify", can: { prev: true, next: true, seek: true, like: true, shuffle: true }, liked: s.liked, shuffle: s.shuffle, repeat: s.repeat };
  }
  if (isRemote()) {
    const r = useSpotifySdk.getState().remote!;
    return { source: tr("music")("spotifyOn", { device: r.device || tr("music")("otherDevice") }), can: { ...none, prev: true, next: true, seek: r.duration > 0 } };
  }
  if (isEmbed()) return { source: tr("music")("spotifyPreview"), can: { ...none, seek: true } };
  if (m.source === "generative") return { source: tr("music")("generated", { mood: tr("room")(`panels.music.moods.${m.mood}`) }), can: { ...none, prev: true, next: true } };
  if (m.source === "library") return { source: tr("music")("library"), can: { ...none, prev: true, next: true } };
  const y = useYouTubeState.getState();
  if (m.source === "youtube") return { source: tr("music")("lofi"), can: { ...none, prev: true, next: true } };
  const p = m.link ? parseMusicLink(m.link) : null;
  return { source: p ? platformName(p.platform) : tr("music")("link"), can: { ...none, prev: p?.platform === "youtube", next: p?.platform === "youtube", seek: !y.live && y.duration > 0 } };
}

/** Where the song is now (seconds), for a progress bar that moves; null when the player doesn't say. */
export function playbackProgress(): { position: number; duration: number } | null {
  const c = current();
  if (!c || c.duration == null || !(c.duration > 0)) return null;
  return { position: Math.max(0, Math.min(c.duration, c.position ?? 0)), duration: c.duration };
}

/**
 * What's playing, from every source, for components. Spotify's embed reports
 * many times a second: only a change in what's shown re-renders.
 */
export function useNowPlayingInfo(): NowPlayingInfo | null {
  const read = (): NowPlayingInfo | null => {
    const c = current();
    if (!c) return null;
    const src = useMusic.getState().source;
    return { title: c.title, artist: c.artist, artwork: c.artwork, playing: c.playing, local: src === "generative" || src === "library", ...sourceOf() };
  };
  const [info, setInfo] = useState(read);
  useEffect(() => {
    let key = "";
    const on = () => {
      const n = read();
      const k = n ? `${n.title}|${n.artist}|${n.artwork ?? ""}|${n.playing}|${n.local}|${n.source}|${JSON.stringify(n.can)}|${n.liked}|${n.shuffle}|${n.repeat}` : "";
      if (k !== key) {
        key = k;
        setInfo(n);
      }
    };
    on();
    const offs = [useMusic.subscribe(on), useSpotifySdk.subscribe(on), useSpotify.subscribe(on), useYouTubeState.subscribe(on)];
    return () => offs.forEach((f) => f());
  }, []);
  return info;
}

function wireActions() {
  const ms = navigator.mediaSession;
  const set = (a: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(a, fn);
    } catch {
      /* unsupported action */
    }
  };
  const play = () => {
    if (!musicOn()) return useBridge.getState().setSoundOn(true);
    if (isSdk()) return sdk$.toggle();
    if (isRemote()) return remote$.toggle();
    if (isEmbed()) return spotify.toggle();
    void useMusic.getState().play();
  };
  const pause = () => {
    if (!musicOn()) return useBridge.getState().setSoundOn(false);
    if (isSdk()) return sdk$.pause();
    if (isRemote()) return remote$.toggle();
    if (isEmbed()) return spotify.toggle();
    useMusic.getState().pause();
  };
  set("play", play);
  set("pause", pause);
  set("stop", pause);
  set("nexttrack", () => (isSdk() ? sdk$.next() : isRemote() ? remote$.next() : useMusic.getState().next()));
  set("previoustrack", () => (isSdk() ? sdk$.prev() : useMusic.getState().prev()));
  set("seekto", (d) => {
    if (d.seekTime == null) return;
    if (isSdk()) sdk$.seek(d.seekTime * 1000);
    else void import("@/engines/music/sources/youtube").then((m) => m.youtube$.seek(d.seekTime!));
  });
}

/** Mount once in the room. */
export function useNowPlaying() {
  // Spotify linked: keep "what's playing" fresh wherever it plays, until Nook's own player takes over
  useEffect(() => {
    const tick = () => {
      if (useMusic.getState().source !== "spotify" || useSpotifySdk.getState().startedKey) return;
      if (!localStorage.getItem("nook.spotify.tokens")) return;
      void readCurrentPlayback();
    };
    tick();
    const id = window.setInterval(tick, 8_000);
    const offSource = useMusic.subscribe((s, p) => s.source !== p.source && tick());
    return () => {
      window.clearInterval(id);
      offSource();
    };
  }, []);
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    wireActions();
    publish();
    const offs = [useMusic.subscribe(schedule), useSpotifySdk.subscribe(schedule), useSpotify.subscribe(schedule), useBridge.subscribe(schedule), useTimer.subscribe(schedule)];
    // the timer and progress move on their own
    const id = window.setInterval(publish, 1000);
    return () => {
      offs.forEach((f) => f());
      window.clearInterval(id);
      holdSession(false, "");
    };
  }, []);
}
