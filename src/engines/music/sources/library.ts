import { validateManifest, type ManifestEntry } from "../manifest";
import { Emitter, type Mood, type MusicBus, type MusicSource, type SourceEnv, type Track } from "../types";

let cache: Promise<ManifestEntry[]> | null = null;

/** Fetch + validate /music/manifest.json (cached). Invalid entries are dropped with a console warning. */
export function loadManifest(force = false): Promise<ManifestEntry[]> {
  if (force || !cache) {
    cache = fetch("/music/manifest.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : []))
      .then((j) => {
        const { tracks, errors } = validateManifest(j);
        if (errors.length) console.warn("[music] manifest issues:", errors);
        return tracks;
      })
      .catch(() => []);
  }
  return cache;
}

const toTrack = (e: ManifestEntry): Track => ({
  title: e.title,
  artist: e.artist,
  license: e.license,
  url: e.source,
});

/** Fisher–Yates; pure for tests. */
function shuffled<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class LibrarySource implements MusicSource {
  readonly id = "library" as const;
  private track$ = new Emitter<Track | null>();
  private playing$ = new Emitter<boolean>();
  private el: HTMLAudioElement | null = null;
  private node: MediaElementAudioSourceNode | null = null;
  private gain: GainNode | null = null;
  private bus: MusicBus | null = null;
  private tracks: ManifestEntry[] = [];
  private order: ManifestEntry[] = [];
  private pos = -1;
  private mood: Mood | null = null;
  private volume = 0.7;
  private disposed = false;

  constructor(
    private env: SourceEnv,
    mood?: Mood,
  ) {
    this.mood = mood ?? null;
  }

  onTrack = this.track$.on;
  onPlaying = this.playing$.on;

  async load() {
    this.tracks = await loadManifest();
    const pool = this.mood ? this.tracks.filter((t) => t.mood === this.mood) : [];
    this.order = shuffled(pool.length ? pool : this.tracks);
    if (!this.tracks.length) throw new Error("empty-library");
    if (this.el || this.disposed) return;
    const bus = await this.env.getBus();
    if (!bus || this.disposed) throw new Error("audio-locked");
    this.bus = bus;
    const el = new Audio();
    el.crossOrigin = "anonymous";
    el.preload = "auto";
    el.addEventListener("ended", () => this.next());
    el.addEventListener("error", () => {
      if (el.src) this.skipBroken();
    });
    el.addEventListener("play", () => this.playing$.emit(true));
    el.addEventListener("pause", () => !el.ended && this.playing$.emit(false));
    // routed through Web Audio so master/limiter/background-audio apply
    this.node = bus.ctx.createMediaElementSource(el);
    this.gain = bus.ctx.createGain();
    this.gain.gain.value = this.volume;
    this.node.connect(this.gain).connect(bus.musicIn);
    this.el = el;
  }

  private errors = 0;
  private skipBroken() {
    if (++this.errors >= this.order.length) {
      this.errors = 0;
      this.playing$.emit(false);
      return;
    }
    this.next();
  }

  private cue(i: number) {
    if (!this.el || !this.order.length) return;
    this.pos = (i + this.order.length) % this.order.length;
    const t = this.order[this.pos];
    this.el.src = t.url;
    this.track$.emit(toTrack(t));
    void this.el.play().catch(() => this.playing$.emit(false));
  }

  async play() {
    await this.load();
    if (!this.el || this.disposed) return;
    if (this.bus!.ctx.state !== "running") await this.bus!.ctx.resume().catch(() => {});
    if (this.pos < 0 || !this.el.src) this.cue(0);
    else void this.el.play().catch(() => {});
  }
  pause() {
    this.el?.pause();
  }
  next() {
    this.cue(this.pos + 1);
  }
  prev() {
    // restart if we're >3 s in, else previous track
    if (this.el && this.el.currentTime > 3) this.el.currentTime = 0;
    else this.cue(this.pos - 1);
  }
  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    // a gain, not the element's own volume: iPhone and iPad ignore that one
    if (this.gain) this.gain.gain.setTargetAtTime(this.volume, this.gain.context.currentTime, 0.02);
  }
  setMood(m: Mood) {
    this.mood = m;
  }
  dispose() {
    this.disposed = true;
    if (this.el) {
      this.el.pause();
      this.el.removeAttribute("src");
      this.el.load();
    }
    try {
      this.node?.disconnect();
    } catch {}
    this.el = null;
    this.node = null;
    this.track$.clear();
    this.playing$.clear();
  }
}

export function createLibrary(env: SourceEnv, mood?: Mood): MusicSource {
  return new LibrarySource(env, mood);
}
