"use client";

import { tr } from "@/i18n/translator";

/**
 * Spotify Web Playback SDK: Nook becomes a Spotify Connect device named
 * "窩 Nook" and plays full tracks for signed-in Premium listeners. Spotify's
 * own DRM'd audio — it never passes through our audio graph (their terms).
 */
import { create } from "zustand";
import { spotifyApi, spotifySignOut, spotifyToken } from "./spotify-auth";
import { useMusic } from "@/engines/music";
import { writeCache } from "@/lib/cache";

let offVolume: (() => void) | null = null;
function followMusicVolume(apply: (v: number) => void) {
  offVolume?.();
  offVolume = useMusic.subscribe((s, prev) => {
    if (s.volume !== prev.volume) apply(s.volume);
  });
}

interface SdkTrack {
  id: string | null;
  name: string;
  uri: string;
  artists: { name: string }[];
  album: { name: string; images: { url: string }[] };
}
interface SdkState {
  paused: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  /** 0 off, 1 the whole list, 2 this track */
  repeat_mode: 0 | 1 | 2;
  track_window: { current_track: SdkTrack | null; next_tracks: SdkTrack[] };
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

type SdkStatus = "off" | "connecting" | "ready" | "premium-required" | "error";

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
  album: string;
  trackId: string | null;
  shuffle: boolean;
  repeat: 0 | 1 | 2;
  /** the next couple of tracks Spotify has queued */
  upNext: { name: string; artist: string; cover: string | null }[];
  /** is the current track in the listener's Liked Songs (null = unknown / no permission) */
  liked: boolean | null;
  /** what Spotify is playing anywhere right now (read on load, before Nook plays anything) */
  remote: { title: string; artist: string; cover: string | null; context: string | null; device: string; playing: boolean; position: number; duration: number; at: number } | null;
}>()(() => ({
  remote: null,
  album: "",
  trackId: null,
  shuffle: false,
  repeat: 0,
  upNext: [],
  liked: null,
  problem: null,
  candidates: [],
  startedKey: null,
  status: "off",
  deviceId: null,
  paused: true,
  position: 0,
  duration: 0,
  at: 0,
  title: "",
  artist: "",
  cover: null,
  trackUri: null,
}));

// kept on globalThis so a dev hot reload doesn't create a second device and orphan the first
const g = globalThis as { __nookSpotify?: SdkPlayer | null };
let player: SdkPlayer | null = g.__nookSpotify ?? null;
const PLAYER_NAME = "窩 Nook"; // i18n: keep (the device name Spotify shows)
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

/**
 * Spotify's own idea of what's playing (any device), so the card can show the
 * real song and where it is the moment the page opens — no press needed to see it.
 */
export async function readCurrentPlayback() {
  const r = await spotifyApi("/me/player?additional_types=episode").catch(() => null);
  if (!r || r.status === 204 || !r.ok) {
    useSpotifySdk.setState({ remote: null });
    return null;
  }
  const p = (await r.json().catch(() => null)) as {
    is_playing?: boolean;
    progress_ms?: number;
    device?: { name?: string };
    context?: { uri?: string } | null;
    item?: { name?: string; duration_ms?: number; artists?: { name: string }[]; album?: { images?: { url: string }[] }; show?: { name?: string; images?: { url: string }[] } } | null;
  } | null;
  if (!p?.item) return null;
  const remote = {
    title: p.item.name ?? "",
    artist: p.item.artists?.map((a) => a.name).join(", ") ?? p.item.show?.name ?? "",
    cover: p.item.album?.images?.[0]?.url ?? p.item.show?.images?.[0]?.url ?? null,
    context: p.context?.uri ?? null,
    device: p.device?.name ?? "",
    playing: !!p.is_playing,
    position: p.progress_ms ?? 0,
    duration: p.item.duration_ms ?? 0,
    at: Date.now(),
  };
  useSpotifySdk.setState({ remote });
  return remote;
}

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
          writeCache("spotify.premium", true);
          return;
        }
        await wait(800);
      }
      set({ status: "ready", deviceId: device_id, candidates: [device_id] });
      // the player only connects for Premium accounts (Spotify no longer says the plan on /me)
      writeCache("spotify.premium", true);
    })();
  });
  player.addListener("not_ready", (e: never) => {
    log("not_ready", e);
    set({ deviceId: null });
  });
  player.addListener("account_error", (e: { message: string }) => {
    log("account_error", e.message);
    set({ status: "premium-required", problem: tr("music")("sdk.premium") });
    writeCache("spotify.premium", false);
  });
  player.addListener("authentication_error", (e: { message: string }) => {
    log("authentication_error", e.message);
    spotifySignOut();
    set({ status: "off", problem: tr("music")("sdk.loginLost", { msg: e.message }) });
  });
  player.addListener("initialization_error", (e: { message: string }) => {
    log("initialization_error", e.message);
    set({ status: "error", problem: tr("music")("sdk.noBrowser", { msg: e.message }) });
  });
  player.addListener("playback_error", (e: { message: string }) => {
    log("playback_error", e.message);
    // "no list was loaded": the SDK being poked before anything is queued — harmless
    if (/no list was loaded/i.test(e.message)) return;
    set({ problem: tr("music")("sdk.playError", { msg: e.message }) });
  });
  player.addListener("autoplay_failed", () => {
    log("autoplay_failed");
    set({ problem: tr("music")("sdk.autoplay") });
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
      album: t?.album.name ?? "",
      shuffle: s.shuffle,
      repeat: s.repeat_mode,
      upNext: (s.track_window.next_tracks ?? [])
        .slice(0, 3)
        .map((n) => ({ name: n.name, artist: n.artists.map((a) => a.name).join(", "), cover: n.album.images[n.album.images.length - 1]?.url ?? null })),
    });
    saveResume(t?.uri ?? null, s.position);
    const id = t?.id ?? null;
    if (id !== useSpotifySdk.getState().trackId) {
      set({ trackId: id, liked: null });
      if (id) void checkLiked(id);
    }
  });
  // keep the resume point fresh while it plays, and once more as the page goes away
  const tickResume = () => {
    const st = useSpotifySdk.getState();
    if (!st.paused && st.trackUri) saveResume(st.trackUri, st.position + (Date.now() - st.at));
  };
  window.setInterval(tickResume, 5000);
  window.addEventListener("pagehide", tickResume);
  // the room's music volume drives Spotify too (it never enters our audio graph)
  followMusicVolume((v) => void player?.setVolume(v));
  const ok = await player.connect();
  log("connect", ok);
  if (!ok) set({ status: "error", problem: tr("music")("sdk.playerDown") });
}

export function disconnectSpotify() {
  player?.disconnect();
  player = g.__nookSpotify = null;
  useSpotifySdk.setState({ status: "off", startedKey: null, deviceId: null, candidates: [], paused: true, title: "", artist: "", cover: null });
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
const RESUME = "nook.spotify.resume";

/** Remember the track and position within the list Nook started, for the next load. */
function saveResume(track: string | null, pos: number) {
  const key = useSpotifySdk.getState().startedKey;
  if (!key || !track) return;
  try {
    localStorage.setItem(RESUME, JSON.stringify({ key, track, pos, at: Date.now() }));
  } catch {}
}

/**
 * Where to pick the list up: what Spotify itself is playing right now if it's
 * the same list (on any device), else the last place Nook was in it (within a week).
 */
async function resumePoint(key: string, uri: string, single: boolean): Promise<{ track: string; pos: number } | null> {
  const r = await spotifyApi("/me/player").catch(() => null);
  if (r?.status === 200) {
    const p = (await r.json().catch(() => null)) as { context?: { uri?: string } | null; item?: { uri?: string } | null; progress_ms?: number } | null;
    const same = single ? p?.item?.uri === uri : p?.context?.uri === uri;
    if (same && p?.item?.uri) return { track: p.item.uri, pos: p.progress_ms ?? 0 };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(RESUME) ?? "null") as { key: string; track: string; pos: number; at: number } | null;
    if (saved?.key === key && Date.now() - saved.at < 7 * 86_400_000) return { track: saved.track, pos: saved.pos };
  } catch {}
  return null;
}

export async function playOnNook(kind: string, id: string) {
  await player?.activateElement();
  let deviceId = await deviceReady();
  if (!deviceId) {
    useSpotifySdk.setState({ problem: useSpotifySdk.getState().problem ?? tr("music")("sdk.notReady") });
    throw new Error("spotify-not-ready");
  }
  useSpotifySdk.setState({ problem: null });
  const single = kind === "track" || kind === "episode";
  const uri = kind === "collection" ? await likedSongsUri() : `spotify:${kind}:${id}`;
  // the same list again (a reload, another device): carry on where it was, not from the top
  const at = await resumePoint(`${kind}:${id}`, uri, single);
  const body = single ? { uris: [uri], ...(at ? { position_ms: at.pos } : {}) } : { context_uri: uri, ...(at ? { offset: { uri: at.track }, position_ms: at.pos } : {}) };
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
      useSpotifySdk.setState({ problem: tr("music")("sdk.sessionExpired") });
      throw new Error("spotify-auth");
    }
    if (r.status === 403 && /premium/i.test(detail)) {
      useSpotifySdk.setState({ status: "premium-required", problem: tr("music")("sdk.premium") });
      writeCache("spotify.premium", false);
      return;
    }
    if (r.status === 403) {
      // development-mode apps only work for accounts listed under User Management
      useSpotifySdk.setState({ problem: tr("music")("sdk.refused", { msg: spotifyMessage(detail) }) });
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
    useSpotifySdk.setState({ problem: tr("music")("sdk.responded", { status: r.status, msg: spotifyMessage(detail) }) });
    throw new Error(`spotify-play-${r.status}`);
  }
  useSpotifySdk.setState({ problem: tr("music")("sdk.noDevice") });
  throw new Error("spotify-not-ready");
}

/** Your Liked Songs as something to play (Spotify names it after your user id). */
let likedUri: string | null = null;
async function likedSongsUri() {
  if (likedUri) return likedUri;
  const r = await spotifyApi("/me");
  const me = r.ok ? ((await r.json()) as { id?: string }) : null;
  if (!me?.id) throw new Error("spotify-me");
  return (likedUri = `spotify:user:${me.id}:collection`);
}

function spotifyMessage(body: string) {
  try {
    return (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? body.slice(0, 120);
  } catch {
    return body.slice(0, 120) || tr("music")("sdk.noDetails");
  }
}

async function checkLiked(id: string) {
  const r = await spotifyApi(`/me/tracks/contains?ids=${id}`).catch(() => null);
  if (!r?.ok) return; // signed in before the library scopes existed
  const [liked] = (await r.json()) as boolean[];
  if (useSpotifySdk.getState().trackId === id) useSpotifySdk.setState({ liked });
}

/** Web API calls that act on this device (shuffle / repeat take the device id). */
async function onDevice(path: string) {
  const id = useSpotifySdk.getState().deviceId;
  const r = await spotifyApi(`${path}${path.includes("?") ? "&" : "?"}${id ? `device_id=${id}` : ""}`, { method: "PUT" }).catch(() => null);
  if (r && !r.ok && r.status !== 204) console.warn("[nook spotify]", path, r.status, await r.text().catch(() => ""));
}

/** Control Spotify where it's playing now (another device), through the Web API. */
export const remote$ = {
  toggle: () => void remoteCall(useSpotifySdk.getState().remote?.playing ? "/me/player/pause" : "/me/player/play", "PUT"),
  next: () => void remoteCall("/me/player/next", "POST"),
  prev: () => void remoteCall("/me/player/previous", "POST"),
  /** jump to `sec` in the song playing on that device */
  seek: (sec: number) => {
    const r = useSpotifySdk.getState().remote;
    if (r) useSpotifySdk.setState({ remote: { ...r, position: sec * 1000, at: Date.now() } });
    void remoteCall(`/me/player/seek?position_ms=${Math.round(sec * 1000)}`, "PUT");
  },
};
async function remoteCall(path: string, method: "PUT" | "POST") {
  // show the press at once; Spotify's answer follows
  const r = useSpotifySdk.getState().remote;
  if (r && path.endsWith("pause")) useSpotifySdk.setState({ remote: { ...r, playing: false, position: r.position + (Date.now() - r.at), at: Date.now() } });
  if (r && path.endsWith("play")) useSpotifySdk.setState({ remote: { ...r, playing: true, at: Date.now() } });
  const res = await spotifyApi(path, { method }).catch(() => null);
  if (res && !res.ok && res.status !== 204) console.warn("[nook spotify] remote", path, res.status, await res.text().catch(() => ""));
  window.setTimeout(() => void readCurrentPlayback(), 700);
}

export const sdk$ = {
  toggle: () => void player?.activateElement().then(() => player?.togglePlay()),
  pause: () => void player?.pause(),
  next: () => void player?.nextTrack(),
  prev: () => void player?.previousTrack(),
  seek: (ms: number) => void player?.seek(ms),
  volume: (v: number) => void player?.setVolume(v),
  shuffle: () => {
    const v = !useSpotifySdk.getState().shuffle;
    useSpotifySdk.setState({ shuffle: v });
    void onDevice(`/me/player/shuffle?state=${v}`);
  },
  /** off → whole list → this track → off */
  repeat: () => {
    const next = ((useSpotifySdk.getState().repeat + 1) % 3) as 0 | 1 | 2;
    useSpotifySdk.setState({ repeat: next });
    void onDevice(`/me/player/repeat?state=${["off", "context", "track"][next]}`);
  },
  /** ♥: save to / remove from Liked Songs. Returns false when the sign-in lacks permission. */
  like: async () => {
    const { trackId, liked } = useSpotifySdk.getState();
    if (!trackId) return true;
    const r = await spotifyApi(`/me/tracks?ids=${trackId}`, { method: liked ? "DELETE" : "PUT" }).catch(() => null);
    if (r?.status === 403 || r?.status === 401) return false;
    if (r?.ok) useSpotifySdk.setState({ liked: !liked });
    return true;
  },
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
