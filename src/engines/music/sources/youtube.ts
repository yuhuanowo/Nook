/**
 * YouTube IFrame Player API source. Hidden 1x1 player (kept rendered, NOT
 * display:none, otherwise browsers throttle/pause it). Audio comes from
 * YouTube's iframe, so it CANNOT be routed into the Web Audio graph: it does
 * not pass through master/limiter or Media Session, and volume is
 * player.setVolume(0..100) only.
 */
import { Emitter, type MusicSource, type Track } from "../types";
import { DEFAULT_STATION_ID, YOUTUBE_STATIONS } from "./youtube-stations";

interface YTPlayer {
  loadVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  setVolume(v: number): void;
  getVideoData(): { title?: string; author?: string; video_id?: string };
  destroy(): void;
}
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
  ) {}

  onTrack = this.track$.on;
  onPlaying = this.playing$.on;

  private station() {
    return YOUTUBE_STATIONS.find((s) => s.id === this.getStationId()) ?? YOUTUBE_STATIONS[0];
  }

  load(): Promise<void> {
    return (this.ready ??= this.doLoad());
  }

  private async doLoad() {
    const YT = await loadApi();
    if (this.disposed) return;
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText =
      "position:fixed;right:0;bottom:0;width:1px;height:1px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1";
    const inner = document.createElement("div");
    host.appendChild(inner);
    document.body.appendChild(host);
    this.host = host;
    const st = this.station();
    this.tries = [st.videoId, ...(st.fallbackIds ?? [])];
    await new Promise<void>((resolve) => {
      this.player = new YT.Player(inner, {
        width: 1,
        height: 1,
        videoId: this.tries[0],
        playerVars: { autoplay: 0, controls: 0, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => {
            this.player?.setVolume(Math.round(this.volume * 100));
            resolve();
          },
          onStateChange: (e: { data: number }) => this.onState(e.data),
          onError: () => this.onError(),
        },
      });
    });
  }

  private onState(s: number) {
    if (s === STATE_PLAYING) {
      this.playing$.emit(true);
      this.emitTrack();
    } else if (s === STATE_PAUSED || s === STATE_ENDED) this.playing$.emit(false);
  }

  private emitTrack() {
    const d = this.player?.getVideoData();
    const st = this.station();
    this.track$.emit({
      title: d?.title || st.name,
      artist: d?.author || "YouTube",
      url: `https://www.youtube.com/watch?v=${d?.video_id ?? st.videoId}`,
    });
  }

  private onError() {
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
    this.player?.setVolume(Math.round(this.volume * 100));
  }
  dispose() {
    this.disposed = true;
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

export { DEFAULT_STATION_ID };
