"use client";

/**
 * Spotify Web Playback SDK: Nook becomes a Spotify Connect device named
 * "窩 Nook" and plays full tracks for signed-in Premium listeners. Spotify's
 * own DRM'd audio — it never passes through our audio graph (their terms).
 */
import { create } from "zustand";
import { spotifyApi, spotifySignOut, spotifyToken } from "./spotify-auth";

interface SdkTrack {
  name: string;
  uri: string;
  artists: { name: string }[];
  album: { images: { url: string }[] };
}
interface SdkState {
  paused: boolean;
  position: number;
  duration: number;
  track_window: { current_track: SdkTrack | null };
}
interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(ev: string, cb: (e: never) => void): void;
  togglePlay(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  nextTrack(): Promise<void>;
  previousTrack(): Promise<void>;
  seek(ms: number): Promise<void>;
  setVolume(v: number): Promise<void>;
  activateElement(): Promise<void>;
}
declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: { Player: new (o: { name: string; getOAuthToken: (cb: (t: string) => void) => void; volume: number }) => SdkPlayer };
  }
}

export type SdkStatus = "off" | "connecting" | "ready" | "premium-required" | "error";

export const useSpotifySdk = create<{
  status: SdkStatus;
  deviceId: string | null;
  paused: boolean;
  position: number;
  duration: number;
  /** when position was read, to interpolate the progress bar */
  at: number;
  title: string;
  artist: string;
  cover: string | null;
  trackUri: string | null;
}>()(() => ({ status: "off", deviceId: null, paused: true, position: 0, duration: 0, at: 0, title: "", artist: "", cover: null, trackUri: null }));

let player: SdkPlayer | null = null;
let sdk: Promise<void> | null = null;

const loadSdk = () =>
  (sdk ??= new Promise<void>((resolve, reject) => {
    if (window.Spotify) return resolve();
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const s = document.createElement("script");
    s.src = "https://sdk.scdn.co/spotify-player.js";
    s.async = true;
    s.onerror = () => reject(new Error("spotify-sdk-blocked"));
    document.body.appendChild(s);
  }));

export async function connectSpotify(volume: number) {
  if (player) return;
  const set = useSpotifySdk.setState;
  set({ status: "connecting" });
  try {
    await loadSdk();
  } catch {
    set({ status: "error" });
    return;
  }
  player = new window.Spotify!.Player({
    name: "窩 Nook",
    volume,
    getOAuthToken: (cb) => void spotifyToken().then((t) => t && cb(t)),
  });
  player.addListener("ready", ({ device_id }: { device_id: string }) => set({ status: "ready", deviceId: device_id }));
  player.addListener("not_ready", () => set({ deviceId: null }));
  player.addListener("account_error", () => set({ status: "premium-required" }));
  player.addListener("authentication_error", () => {
    spotifySignOut();
    set({ status: "off" });
  });
  player.addListener("initialization_error", () => set({ status: "error" }));
  player.addListener("player_state_changed", (s: SdkState | null) => {
    if (!s) return;
    const t = s.track_window.current_track;
    set({
      paused: s.paused,
      position: s.position,
      duration: s.duration,
      at: Date.now(),
      title: t?.name ?? "",
      artist: t?.artists.map((a) => a.name).join(", ") ?? "",
      cover: t?.album.images[0]?.url ?? null,
      trackUri: t?.uri ?? null,
    });
  });
  await player.connect();
}

export function disconnectSpotify() {
  player?.disconnect();
  player = null;
  useSpotifySdk.setState({ status: "off", deviceId: null, paused: true, title: "", artist: "", cover: null });
}

/** Start a playlist / album / track on the Nook device. Call from a click (iOS needs the gesture). */
export async function playOnNook(kind: string, id: string) {
  await player?.activateElement();
  const { deviceId } = useSpotifySdk.getState();
  if (!deviceId) throw new Error("spotify-not-ready");
  const body = kind === "track" || kind === "episode" ? { uris: [`spotify:${kind}:${id}`] } : { context_uri: `spotify:${kind}:${id}` };
  const r = await spotifyApi(`/me/player/play?device_id=${deviceId}`, { method: "PUT", body: JSON.stringify(body) });
  if (r.status === 403) useSpotifySdk.setState({ status: "premium-required" });
  else if (!r.ok && r.status !== 204) throw new Error(`spotify-play-${r.status}`);
}

export const sdk$ = {
  toggle: () => void player?.activateElement().then(() => player?.togglePlay()),
  next: () => void player?.nextTrack(),
  prev: () => void player?.previousTrack(),
  seek: (ms: number) => void player?.seek(ms),
  volume: (v: number) => void player?.setVolume(v),
};
