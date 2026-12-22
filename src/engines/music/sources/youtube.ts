import { tr } from "@/i18n/translator";
/**
 * YouTube IFrame Player API source. The player is VISIBLE (YouTube's terms
 * forbid hidden players): it mounts into the media float's slot, which shows
 * it as a small live tile or a full card. Audio comes from
 * YouTube's iframe, so it CANNOT be routed into the Web Audio graph: it does
 * not pass through master/limiter or Media Session, and volume is
 * player.setVolume(0..100) only.
 */
import { Emitter, type MusicSource, type Track } from "../types";
import { create } from "zustand";
import { YOUTUBE_STATIONS } from "./youtube-stations";

interface YTPlayer {
  loadVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  setVolume(v: number): void;
  mute(): void;
  unMute(): void;
  getVideoData(): { title?: string; author?: string; video_id?: string };
  nextVideo(): void;
  previousVideo(): void;
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(sec: number, allowSeekAhead: boolean): void;
  setShuffle(on: boolean): void;
  setLoop(on: boolean): void;
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  destroy(): void;
}

/**
 * What the card shows for the live YouTube player: position (polled once a
 * second while playing — the iframe API has no time events), playlist place,
 * and the shuffle / loop switches.
 */
export const useYouTubeState = create<{
  position: number;
  duration: number;
  /** a live stream (no length, no seeking) */
  live: boolean;
  index: number;
  count: number;
  shuffle: boolean;
  loop: boolean;
}>()(() => ({ position: 0, duration: 0, live: false, index: 0, count: 0, shuffle: false, loop: false }));

let active: YouTubeSource | null = null;

/** Controls for whichever YouTube player is on screen. */
export const youtube$ = {
  seek: (sec: number) => active?.seek(sec),
  shuffle: () => active?.toggleShuffle(),
  loop: () => active?.toggleLoop(),
};
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return (apiPromise ??= new Promise<YTNamespace>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT!);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      reject(new Error("youtube-api-blocked"));
    };
    document.head.appendChild(s);
  }));
}

const STATE_PLAYING = 1;
const STATE_PAUSED = 2;
const STATE_ENDED = 0;

export class YouTubeSource implements MusicSource {
  readonly id = "youtube" as const;
  private track$ = new Emitter<Track | null>();
  private playing$ = new Emitter<boolean>();
  private host: HTMLDivElement | null = null;
  private player: YTPlayer | null = null;
  private ready: Promise<void> | null = null;
  private volume = 0.7;
  private disposed = false;
  private tries: string[] = [];

  constructor(
    private getStationId: () => string,
    private setStationId: (id: string) => void,
    /** a pasted video / playlist instead of the stations */
    private custom?: { videoId?: string; listId?: string; url: string },
  ) {}

  onTrack = this.track$.on;
  onPlaying = this.playing$.on;

  private station() {
    return YOUTUBE_STATIONS.find((s) => s.id === this.getStationId()) ?? YOUTUBE_STATIONS[0];
  }

  load(): Promise<void> {
    // the card's controls act on whichever player loaded last
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    active = this;
    return (this.ready ??= this.doLoad());
  }

  private async doLoad() {
    const YT = await loadApi();
    if (this.disposed) return;
    // YouTube's terms: the player must stay visible. It lives in the media float's slot.
    const host = document.createElement("div");
    host.className = "nook-media-frame";
    const inner = document.createElement("div");
    host.appendChild(inner);
    (await mediaSlot()).appendChild(host);
    this.host = host;
    const st = this.station();
    this.tries = this.custom ? [this.custom.videoId ?? ""] : [st.videoId, ...(st.fallbackIds ?? [])];
    const list = this.custom?.listId;
    await new Promise<void>((resolve) => {
      this.player = new YT.Player(inner, {
        width: "100%",
        height: "100%",
        ...(this.tries[0] ? { videoId: this.tries[0] } : {}),
        playerVars: {
          autoplay: 0,
          controls: 1,
          playsinline: 1,
          rel: 0,
          // the video stays in Nook's card: no YouTube fullscreen (a double-click used to take over the screen)
          fs: 0,
          disablekb: 1,
          origin: location.origin,
          ...(list ? { listType: "playlist", list } : {}),
        },
        events: {
          onReady: () => {
            this.applyVolume();
            resolve();
          },
          onStateChange: (e: { data: number }) => this.onState(e.data),
          onError: () => this.onError(),
        },
      });
    });
  }

  private poll = 0;
  private onState(s: number) {
    if (s === STATE_PLAYING) {
      this.playing$.emit(true);
      this.emitTrack();
      this.readTime();
      window.clearInterval(this.poll);
      this.poll = window.setInterval(() => this.readTime(), 1000);
    } else if (s === STATE_PAUSED || s === STATE_ENDED) {
      this.playing$.emit(false);
      window.clearInterval(this.poll);
      this.readTime();
    }
  }

  private readTime() {
    const p = this.player;
    if (!p) return;
    try {
      const duration = p.getDuration() || 0;
      const list = p.getPlaylist?.() ?? null;
      useYouTubeState.setState({
        position: p.getCurrentTime() || 0,
        duration,
        // live streams report a duration that keeps growing with the stream (or 0)
        live: !this.custom || duration === 0,
        index: list ? p.getPlaylistIndex() : 0,
        count: list?.length ?? 0,
      });
    } catch {}
  }

  seek(sec: number) {
    this.player?.seekTo(sec, true);
    useYouTubeState.setState({ position: sec });
  }
  toggleShuffle() {
    const v = !useYouTubeState.getState().shuffle;
    this.player?.setShuffle(v);
    useYouTubeState.setState({ shuffle: v });
  }
  toggleLoop() {
    const v = !useYouTubeState.getState().loop;
    this.player?.setLoop(v);
    useYouTubeState.setState({ loop: v });
  }

  private emitTrack() {
    const d = this.player?.getVideoData();
    const st = this.custom ? { name: "YouTube", videoId: this.custom.videoId ?? "" } : this.station();
    this.track$.emit({
      title: d?.title || st.name,
      artist: d?.author || "YouTube",
      url: `https://www.youtube.com/watch?v=${d?.video_id ?? st.videoId}`,
      artwork: `https://i.ytimg.com/vi/${d?.video_id ?? st.videoId}/hqdefault.jpg`,
    });
  }

  private onError() {
    if (this.custom) {
      // a pasted playlist skips unplayable entries; a single video just stops
      if (this.custom.listId) this.player?.nextVideo();
      else {
        this.playing$.emit(false);
        this.track$.emit({ title: tr("music")("engine.videoBlocked"), artist: tr("music")("engine.videoBlockedHint"), url: this.custom.url });
      }
      return;
    }
    // 100 not found / 101,150 embedding disabled / live ended: try fallback ids, then next station
    this.tries.shift();
    if (this.tries.length) {
      this.player?.loadVideoById(this.tries[0]);
      return;
    }
    const i = YOUTUBE_STATIONS.findIndex((s) => s.id === this.station().id);
    const nextSt = YOUTUBE_STATIONS[(i + 1) % YOUTUBE_STATIONS.length];
    if (nextSt.id === this.station().id) {
      this.playing$.emit(false);
      return;
    }
    this.setStationId(nextSt.id);
    this.switchStation();
  }

  /** Call after the station id in the store changed. */
  switchStation() {
    const st = this.station();
    this.tries = [st.videoId, ...(st.fallbackIds ?? [])];
    this.track$.emit({ title: st.name, artist: "YouTube" });
    this.player?.loadVideoById(this.tries[0]);
  }

  async play() {
    await this.load();
    this.player?.playVideo();
  }
  pause() {
    this.player?.pauseVideo();
  }
  private step(d: number) {
    if (this.custom) {
      if (d > 0) this.player?.nextVideo();
      else this.player?.previousVideo();
      return;
    }
    const i = YOUTUBE_STATIONS.findIndex((s) => s.id === this.station().id);
    const n = YOUTUBE_STATIONS[(i + d + YOUTUBE_STATIONS.length) % YOUTUBE_STATIONS.length];
    this.setStationId(n.id);
    this.switchStation();
  }
  next() {
    this.step(1);
  }
  prev() {
    this.step(-1);
  }
  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    this.applyVolume();
  }
  /** iPhone and iPad ignore a volume but do mute, so silence is a mute */
  private applyVolume() {
    if (!this.player) return;
    this.player.setVolume(Math.round(this.volume * 100));
    if (this.volume === 0) this.player.mute();
    else this.player.unMute();
  }
  dispose() {
    this.disposed = true;
    window.clearInterval(this.poll);
    if (active === this) {
      active = null;
      useYouTubeState.setState({ position: 0, duration: 0, index: 0, count: 0, shuffle: false, loop: false });
    }
    try {
      this.player?.destroy();
    } catch {}
    this.host?.remove();
    this.player = null;
    this.host = null;
    this.track$.clear();
    this.playing$.clear();
  }
}

/** The media float renders `#nook-media-slot`; wait briefly for it after the source switch re-renders. */
export async function mediaSlot(): Promise<HTMLElement> {
  for (let i = 0; i < 60; i++) {
    // the visible one: moving between pages (/ → /r/…) keeps the previous page's room in the document, hidden, with
    // its own slot of the same id, and getElementById may answer that one
    const all = [...document.querySelectorAll<HTMLElement>("#nook-media-slot")];
    const el = all.find((x) => x.checkVisibility?.() ?? true) ?? all[0];
    if (el) return el;
    await new Promise((r) => requestAnimationFrame(r));
  }
  const el = document.createElement("div");
  el.id = "nook-media-slot";
  el.style.cssText = "position:fixed;left:16px;bottom:72px;width:320px;height:180px;z-index:30";
  document.body.appendChild(el);
  return el;
}
