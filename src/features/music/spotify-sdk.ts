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
  /** last thing Spotify told us went wrong, shown on the card */
  problem: string | null;
  /** Web API ids named "窩 Nook" (another open tab can add a second one) */
  candidates: string[];
  /** "kind:id" of what Nook last started, so the card knows the current track belongs to it */
  startedKey: string | null;
}>()(() => ({ problem: null, candidates: [], startedKey: null, status: "off", deviceId: null, paused: true, position: 0, duration: 0, at: 0, title: "", artist: "", cover: null, trackUri: null }));

// kept on globalThis so a dev hot reload doesn't create a second device and orphan the first
const g = globalThis as { __nookSpotify?: SdkPlayer | null };
let player: SdkPlayer | null = g.__nookSpotify ?? null;
const PLAYER_NAME = "窩 Nook";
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
  player = g.__nookSpotify = new window.Spotify!.Player({
    name: PLAYER_NAME,
    volume,
    getOAuthToken: (cb) => void spotifyToken().then((t) => t && cb(t)),
  });
  const log = (ev: string, e?: unknown) => console.warn(`[nook spotify] ${ev}`, e ?? "");
  player.addListener("ready", ({ device_id }: { device_id: string }) => {
    log("ready", device_id);
    // the Web API knows this player under a different id than the SDK reports:
    // look it up by name before the first press of play
    set({ status: "connecting", deviceId: null, problem: null });
    void (async () => {
      for (let i = 0; i < 10; i++) {
        const ids = await namedDevices();
        if (ids.length) {
          set({ status: "ready", deviceId: ids[ids.length - 1], candidates: ids, problem: null });
          return;
        }
        await wait(800);
      }
      set({ status: "ready", deviceId: device_id, candidates: [device_id] });
    })();
  });
  player.addListener("not_ready", (e: never) => {
    log("not_ready", e);
    set({ deviceId: null });
  });
  player.addListener("account_error", (e: { message: string }) => {
    log("account_error", e.message);
    set({ status: "premium-required", problem: "這個 Spotify 帳號不是 Premium，只能用試聽。" });
  });
  player.addListener("authentication_error", (e: { message: string }) => {
    log("authentication_error", e.message);
    spotifySignOut();
    set({ status: "off", problem: `Spotify 登入失效：${e.message}` });
  });
  player.addListener("initialization_error", (e: { message: string }) => {
    log("initialization_error", e.message);
    set({ status: "error", problem: `這個瀏覽器無法用 Spotify 播放（${e.message}）。` });
  });
  player.addListener("playback_error", (e: { message: string }) => {
    log("playback_error", e.message);
    // "no list was loaded": the SDK being poked before anything is queued — harmless
    if (/no list was loaded/i.test(e.message)) return;
    set({ problem: `播放出錯：${e.message}` });
  });
  player.addListener("autoplay_failed", () => {
    log("autoplay_failed");
    set({ problem: "瀏覽器擋了自動播放，請再按一次播放。" });
  });
  player.addListener("player_state_changed", (s: SdkState | null) => {
    log("state", s ? { paused: s.paused, track: s.track_window.current_track?.name } : null);
    if (!s) return;
    const t = s.track_window.current_track;
    set({
      ...(s.paused ? {} : { problem: null }),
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
  const ok = await player.connect();
  log("connect", ok);
  if (!ok) set({ status: "error", problem: "連不上 Spotify 播放器。" });
}

export function disconnectSpotify() {
  player?.disconnect();
  player = g.__nookSpotify = null;
  useSpotifySdk.setState({ status: "off", deviceId: null, candidates: [], paused: true, title: "", artist: "", cover: null });
}

/** Start a playlist / album / track on the Nook device. Call from a click (iOS needs the gesture). */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The devices Spotify's Web API actually knows for this account. */
async function apiDevices(): Promise<{ id: string; name: string; is_active: boolean; type: string }[]> {
  const r = await spotifyApi("/me/player/devices").catch(() => null);
  if (!r?.ok) {
    console.warn("[nook spotify] devices", r?.status, await r?.text().catch(() => ""));
    return [];
  }
  const j = (await r.json()) as { devices: { id: string; name: string; is_active: boolean; type: string }[] };
  console.warn("[nook spotify] devices", JSON.stringify(j.devices.map((d) => ({ id: d.id, name: d.name, active: d.is_active, type: d.type }))));
  return j.devices;
}

async function namedDevices() {
  return (await apiDevices()).filter((d) => d.name === PLAYER_NAME).map((d) => d.id);
}

/** The id the Web API uses for this tab's player (it can differ from the SDK's ready id). */
async function resolveDevice(sdkId: string) {
  const list = await apiDevices();
  if (list.some((d) => d.id === sdkId)) return sdkId;
  const byName = list.filter((d) => d.name === PLAYER_NAME);
  if (byName.length) {
    const pick = byName.find((d) => d.is_active) ?? byName[byName.length - 1];
    console.warn("[nook spotify] using api device id", pick.id, "instead of", sdkId);
    useSpotifySdk.setState({ deviceId: pick.id });
    return pick.id;
  }
  return sdkId;
}

async function transferTo(deviceId: string) {
  const r = await spotifyApi("/me/player", { method: "PUT", body: JSON.stringify({ device_ids: [deviceId], play: false }) }).catch(() => null);
  if (r && !r.ok && r.status !== 204) console.warn("[nook spotify] transfer", r.status, await r.text().catch(() => ""));
  return !!r && (r.ok || r.status === 204);
}

/** Wait (up to ~8 s) for the SDK to report its Connect device. */
async function deviceReady() {
  for (let i = 0; i < 75; i++) {
    const { deviceId, status } = useSpotifySdk.getState();
    if (deviceId) return deviceId;
    if (status === "premium-required" || status === "error") return null;
    await wait(200);
  }
  return null;
}

/**
 * Start a playlist / album / track on the Nook device. Call from a click (iOS
 * needs the gesture). A freshly created device can take a moment to be known
 * to Spotify's servers (404 "device not found"): transfer playback to it, then retry.
 */
export async function playOnNook(kind: string, id: string) {
  await player?.activateElement();
  let deviceId = await deviceReady();
  if (!deviceId) {
    useSpotifySdk.setState({ problem: useSpotifySdk.getState().problem ?? "Spotify 播放器還沒準備好。" });
    throw new Error("spotify-not-ready");
  }
  useSpotifySdk.setState({ problem: null });
  const body = kind === "track" || kind === "episode" ? { uris: [`spotify:${kind}:${id}`] } : { context_uri: `spotify:${kind}:${id}` };
  // a new SDK device can take several seconds to be known to the Web API: keep trying for ~12 s
  for (let attempt = 0; attempt < 7; attempt++) {
    const r = await spotifyApi(`/me/player/play?device_id=${deviceId}`, { method: "PUT", body: JSON.stringify(body) });
    if (r.ok || r.status === 204) {
      useSpotifySdk.setState({ startedKey: `${kind}:${id}` });
      return;
    }
    const detail = await r.text().catch(() => "");
    console.warn("[nook spotify] play", r.status, detail);
    if (r.status === 401) {
      useSpotifySdk.setState({ problem: "Spotify 登入過期，請重新登入。" });
      throw new Error("spotify-auth");
    }
    if (r.status === 403 && /premium/i.test(detail)) {
      useSpotifySdk.setState({ status: "premium-required", problem: "這個 Spotify 帳號不是 Premium，只能用試聽。" });
      return;
    }
    if (r.status === 403) {
      // development-mode apps only work for accounts listed under User Management
      useSpotifySdk.setState({ problem: `Spotify 拒絕了（403）：${spotifyMessage(detail)}。開發模式的 App 要在 Dashboard → User Management 加入你的 Spotify email。` });
      throw new Error("spotify-403");
    }
    if (r.status === 404 || r.status === 502 || r.status === 503) {
      // try the other players with our name first, then re-resolve and transfer
      const others = useSpotifySdk.getState().candidates.filter((c) => c !== deviceId);
      if (others.length) {
        deviceId = others[others.length - 1];
        useSpotifySdk.setState({ deviceId, candidates: others });
        continue;
      }
      deviceId = await resolveDevice(deviceId);
      await transferTo(deviceId);
      await wait(Math.min(3000, 500 * (attempt + 1)));
      continue;
    }
    useSpotifySdk.setState({ problem: `Spotify 回應 ${r.status}：${spotifyMessage(detail)}` });
    throw new Error(`spotify-play-${r.status}`);
  }
  useSpotifySdk.setState({ problem: "Spotify 一直找不到 Nook 這個播放裝置。打開 Spotify App 的「裝置」看看有沒有「窩 Nook」。" });
  throw new Error("spotify-not-ready");
}

function spotifyMessage(body: string) {
  try {
    return (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? body.slice(0, 120);
  } catch {
    return body.slice(0, 120) || "沒有說明";
  }
}

export const sdk$ = {
  toggle: () => void player?.activateElement().then(() => player?.togglePlay()),
  pause: () => void player?.pause(),
  next: () => void player?.nextTrack(),
  prev: () => void player?.previousTrack(),
  seek: (ms: number) => void player?.seek(ms),
  volume: (v: number) => void player?.setVolume(v),
};

/** One click from the music panel: connect if needed and start the list right away. */
export async function playSpotify(kind: string, id: string, volume: number) {
  if (!player) await connectSpotify(volume);
  try {
    await playOnNook(kind, id);
  } catch (e) {
    console.warn("[nook spotify] autoplay failed", e);
  }
}
