export type SourceId = "generative" | "library" | "youtube" | "spotify" | "link";
export type Mood = "chill" | "jazzy" | "sleepy" | "piano" | "ambient" | "bossa" | "chiptune";
export const MOODS: readonly Mood[] = ["chill", "jazzy", "sleepy", "piano", "ambient", "bossa", "chiptune"];

export interface Track {
  title: string;
  artist: string;
  license?: string;
  url?: string;
  artwork?: string;
}

/** Shared Web Audio bus handed to sources that produce Web Audio. */
export interface MusicBus {
  ctx: AudioContext;
  musicIn: GainNode;
}

export interface SourceEnv {
  /**
   * Resolve the shared bus. Calls `unlockAudio()` if needed, so the first call
   * must happen synchronously inside a user gesture (the store's `play` does).
   */
  getBus: () => Promise<MusicBus | null>;
}

/** Common interface for every music source. */
export interface MusicSource {
  readonly id: SourceId;
  load(): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  next(): void;
  prev(): void;
  setVolume(v: number): void;
  dispose(): void;
  onTrack(cb: (t: Track | null) => void): () => void;
  /** Fired when playback state changes outside our control (ended, error, user used the embed). */
  onPlaying(cb: (playing: boolean) => void): () => void;
  /** Optional: generative reacts to mood. */
  setMood?(m: Mood): void;
}

/** Tiny helper so sources don't repeat listener plumbing. */
export class Emitter<T> {
  private ls = new Set<(v: T) => void>();
  on = (cb: (v: T) => void) => {
    this.ls.add(cb);
    return () => {
      this.ls.delete(cb);
    };
  };
  emit(v: T) {
    for (const l of this.ls) l(v);
  }
  clear() {
    this.ls.clear();
  }
}
