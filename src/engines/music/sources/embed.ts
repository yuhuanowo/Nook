import { tr } from "@/i18n/translator";
/**
 * Official embeds for pasted SoundCloud / Apple Music / NetEase links. The
 * provider's player is shown in the media float and plays its own audio.
 * SoundCloud has a widget API, so play / pause / next / volume work from Nook;
 * Apple Music and NetEase embeds can only be controlled inside their player.
 */
import { Emitter, type MusicSource, type Track } from "../types";
import { platformName, type MusicLink } from "./links";
import { mediaSlot } from "./youtube";

interface SCWidget {
  bind(ev: string, cb: (e?: unknown) => void): void;
  play(): void;
  pause(): void;
  next(): void;
  prev(): void;
  setVolume(v: number): void;
  getCurrentSound(cb: (s: { title?: string; user?: { username?: string }; artwork_url?: string; permalink_url?: string } | null) => void): void;
}
declare global {
  interface Window {
    SC?: { Widget: ((el: HTMLIFrameElement) => SCWidget) & { Events: Record<string, string> } };
  }
}

let scApi: Promise<void> | null = null;
const loadSc = () =>
  (scApi ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://w.soundcloud.com/player/api.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("soundcloud-api-blocked"));
    document.head.appendChild(s);
  }));

export class EmbedSource implements MusicSource {
  readonly id = "link" as const;
  private track$ = new Emitter<Track | null>();
  private playing$ = new Emitter<boolean>();
  private frame: HTMLIFrameElement | null = null;
  private sc: SCWidget | null = null;
  private ready: Promise<void> | null = null;
  private volume = 0.6;
  onTrack = this.track$.on;
  onPlaying = this.playing$.on;

  constructor(private link: MusicLink) {}

  /** true when Nook's own buttons can drive this player */
  get controllable() {
    return this.link.platform === "soundcloud";
  }

  load() {
    return (this.ready ??= this.doLoad());
  }

  private async doLoad() {
    const f = document.createElement("iframe");
    f.className = "nook-media-frame";
    f.src = this.link.embedUrl;
    f.title = tr("music")("engine.playerTitle", { platform: platformName(this.link.platform) });
    f.allow = "autoplay; encrypted-media; clipboard-write";
    f.setAttribute("loading", "eager");
    f.style.cssText = "border:0;width:100%;height:100%;display:block";
    if (this.link.platform === "apple")
      f.setAttribute("sandbox", "allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation");
    (await mediaSlot()).appendChild(f);
    this.frame = f;
    this.track$.emit({ title: platformName(this.link.platform), artist: tr("music")("engine.pickInPlayer"), url: this.link.url });
    if (this.link.platform !== "soundcloud") return;
    await loadSc();
    const SC = window.SC!;
    const w = SC.Widget(f);
    await new Promise<void>((resolve) => w.bind(SC.Widget.Events.READY, () => resolve()));
    this.sc = w;
    w.setVolume(Math.round(this.volume * 100));
    w.bind(SC.Widget.Events.PLAY, () => {
      this.playing$.emit(true);
      w.getCurrentSound((s) => s && this.track$.emit({ title: s.title ?? "SoundCloud", artist: s.user?.username ?? "SoundCloud", url: s.permalink_url, artwork: s.artwork_url ?? undefined }));
    });
    w.bind(SC.Widget.Events.PAUSE, () => this.playing$.emit(false));
    w.bind(SC.Widget.Events.FINISH, () => this.playing$.emit(false));
  }

  async play() {
    await this.load();
    if (this.sc) this.sc.play();
    // Apple Music / NetEase start from their own play button (no API): don't claim to be playing
    else this.playing$.emit(false);
  }
  pause() {
    this.sc?.pause();
  }
  next() {
    this.sc?.next();
  }
  prev() {
    this.sc?.prev();
  }
  setVolume(v: number) {
    this.volume = v;
    this.sc?.setVolume(Math.round(v * 100));
  }
  dispose() {
    this.frame?.remove();
    this.frame = null;
    this.sc = null;
    this.track$.clear();
    this.playing$.clear();
  }
}
