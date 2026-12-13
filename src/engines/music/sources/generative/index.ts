import { tr } from "@/i18n/translator";
/**
 * Endless lo-fi generator on the shared AudioContext (Tone.js 15 nodes, own
 * look-ahead scheduler so we don't fight other users of Tone.Transport).
 * Ideas adapted from meel-hd/lofi-engine (MIT, (c) 2025 Mehdi El Oualy).
 */
import type * as ToneNS from "tone";
import { useSongClock } from "./songClock";
import { useBridge } from "@/engines/bridge/store";
import { songCover } from "./cover";
import { daylight, defaultLocation, effectiveTime, effectiveWeather, skyAt } from "@/engines/bridge/derive";
import { Emitter, type Mood, type MusicBus, type MusicSource, type SourceEnv, type Track } from "../../types";
import {
  arpNote,
  arrangeSong,
  bassNote,
  COMP_STEPS,
  motifMidi,
  SONG_SECTIONS,
  songName,
  walkingNote,
  type Arrangement,
  drumBar,
  generateFill,
  generateProgression,
  mulberry32,
  pickBpm,
  resolveStyle,
  sectionOf,
  swingOffset,
  voiceChord,
  type DrumBar,
  type Progression,
  type Section,
  type Style,
} from "./theory";

type ToneModule = typeof ToneNS;

// seconds scheduled ahead: short while visible (snappy controls), long in a background tab,
// where browsers run timers only about once a second and a short window would leave gaps
/** the catalogue keys (engine.keys.<id>, engine.groove.<id>) for the instrument and groove words */
const keyLabel = (id: string) => (id in KEYS_IDS ? tr("music")(`engine.keys.${id as KeyId}`) : id);
const grooveLabel = (id: string) => (id in GROOVE_IDS ? tr("music")(`engine.groove.${id as GrooveId}`) : id);
const KEYS_IDS: Record<"rhodes" | "vibes" | "piano" | "nylon" | "pad" | "chip", true> = { rhodes: true, vibes: true, piano: true, nylon: true, pad: true, chip: true };
const GROOVE_IDS: Record<"boombap" | "laidback" | "halftime" | "shuffle" | "sparse" | "broken", true> = { boombap: true, laidback: true, halftime: true, shuffle: true, sparse: true, broken: true };
type KeyId = keyof typeof KEYS_IDS;
type GrooveId = keyof typeof GROOVE_IDS;

const lookahead = () => (typeof document !== "undefined" && document.hidden ? 2.5 : 0.5);
const TICK_MS = 120;

export function readStyleInput(mood: Mood) {
  const s = useBridge.getState();
  const rain = effectiveWeather(s).rain;
  const loc = s.location ?? defaultLocation();
  const sky = skyAt(effectiveTime(s), loc.lat, loc.lon);
  const night = daylight(sky.sunAltitude) < 0.25;
  return { mood, rain, night };
}

export class GenerativeSource implements MusicSource {
  readonly id = "generative" as const;
  private track$ = new Emitter<Track | null>();
  private playing$ = new Emitter<boolean>();
  private mood: Mood = "chill";
  private volume = 0.7;
  private bus: MusicBus | null = null;
  private T: ToneModule | null = null;
  private nodes: { dispose(): void }[] = [];
  // instruments
  private out!: ToneNS.Gain;
  private lp!: ToneNS.Filter;
  private reverb!: ToneNS.Reverb;
  private keys!: ToneNS.PolySynth;
  private piano!: ToneNS.PolySynth;
  private pad!: ToneNS.PolySynth;
  private nylon!: ToneNS.PolySynth;
  private chip!: ToneNS.PolySynth;
  private vibes!: ToneNS.PolySynth;
  private bass!: ToneNS.MonoSynth;
  private kick!: ToneNS.MembraneSynth;
  private snare!: ToneNS.NoiseSynth;
  private hat!: ToneNS.NoiseSynth;
  private crackle!: ToneNS.NoiseSynth;
  private hiss!: ToneNS.Noise;
  private hissGain!: ToneNS.Gain;
  // scheduler
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextTime = 0;
  private step = 0;
  /** 16th steps since play started: the clock the ambient loops phase against */
  private total = 0;
  private bar = 0;
  private bpm = 80;
  private style: Style = resolveStyle({ mood: "chill", rain: 0, night: false });
  private prog: Progression | null = null;
  private drums: DrumBar | null = null;
  private lastVoicing: number[] | null = null;
  private cycle = -1;
  private section: Section = "intro";
  /** the song playing (its seed makes it repeatable), the ones before it, and a switch waiting for the next bar */
  private seed = (Math.random() * 2 ** 32) >>> 0;
  private history: number[] = [];
  private pending: number | null = null;
  private songStarted = false;
  /** this song's lead sound, groove, bass line and motif */
  private arr: Arrangement | null = null;
  private rng = mulberry32((Math.random() * 2 ** 32) >>> 0);
  private unsub: (() => void) | null = null;
  private isPlaying = false;
  private disposed = false;
  private loading: Promise<void> | null = null;

  constructor(private env: SourceEnv) {}

  onTrack = this.track$.on;
  onPlaying = this.playing$.on;

  load(): Promise<void> {
    return (this.loading ??= this.doLoad());
  }

  private async doLoad() {
    const bus = await this.env.getBus();
    if (!bus || this.disposed) throw new Error("audio-locked");
    this.bus = bus;
    const T = await import("tone");
    if (this.disposed) return;
    this.T = T;
    if ((T.getContext() as { rawContext?: unknown }).rawContext !== bus.ctx) T.setContext(bus.ctx);

    const own = <N extends { dispose(): void }>(n: N): N => (this.nodes.push(n), n);
    this.out = own(new T.Gain(0));
    this.lp = own(new T.Filter(this.style.cutoff, "lowpass"));
    this.reverb = own(new T.Reverb({ decay: 3.2, preDelay: 0.02, wet: this.style.reverb }));
    // tape wow & flutter + slight drift
    const wow = own(new T.Vibrato({ frequency: 0.55, depth: 0.06 }));
    const flutter = own(new T.Vibrato({ frequency: 5.5, depth: 0.012 }));
    const chorus = own(new T.Chorus({ frequency: 1.6, delayTime: 3.5, depth: 0.5, wet: 0.5 }).start());
    const trem = own(new T.Tremolo({ frequency: 4.2, depth: 0.2, wet: 0.7 }).start());
    const keysBus = own(new T.Gain(0.55));
    const drumBus = own(new T.Gain(0.9));

    this.keys = own(
      new T.PolySynth(T.FMSynth, {
        harmonicity: 1,
        modulationIndex: 1.4,
        oscillator: { type: "sine" },
        modulation: { type: "sine" },
        envelope: { attack: 0.008, decay: 1.4, sustain: 0.18, release: 1.6 },
        modulationEnvelope: { attack: 0.002, decay: 0.35, sustain: 0.1, release: 0.8 },
        volume: -8,
      } as never),
    );
    this.keys.maxPolyphony = 24; // chords overlap through a 1.6 s release; 10 voices dropped notes
    // felt piano: a soft FM tine with a long natural decay and no sustain
    this.piano = own(
      new T.PolySynth(T.FMSynth, {
        harmonicity: 2,
        modulationIndex: 0.7,
        oscillator: { type: "sine" },
        modulation: { type: "triangle" },
        envelope: { attack: 0.004, decay: 2.6, sustain: 0, release: 1.8 },
        modulationEnvelope: { attack: 0.002, decay: 0.6, sustain: 0, release: 0.6 },
        volume: -10,
      } as never),
    );
    this.piano.maxPolyphony = 24;
    // ambient pad: detuned saws that swell in and hang
    this.pad = own(
      new T.PolySynth(T.Synth, {
        oscillator: { type: "fatsawtooth", count: 3, spread: 24 },
        envelope: { attack: 2.2, decay: 1.5, sustain: 0.75, release: 4 },
        volume: -24,
      } as never),
    );
    this.pad.maxPolyphony = 16;
    // nylon guitar for bossa: a quick pluck that dies fast
    this.nylon = own(
      new T.PolySynth(T.Synth, {
        oscillator: { type: "triangle" },
        envelope: { attack: 0.003, decay: 0.5, sustain: 0.04, release: 0.35 },
        volume: -9,
      } as never),
    );
    this.nylon.maxPolyphony = 16;
    // 8-bit: a square lead
    this.chip = own(
      new T.PolySynth(T.Synth, {
        oscillator: { type: "square" },
        envelope: { attack: 0.001, decay: 0.12, sustain: 0.25, release: 0.04 },
        volume: -22,
      } as never),
    );
    this.chip.maxPolyphony = 12;
    // vibraphone: bright bell-like FM with a slow motor tremolo
    this.vibes = own(
      new T.PolySynth(T.FMSynth, {
        harmonicity: 3.5,
        modulationIndex: 1.8,
        oscillator: { type: "sine" },
        modulation: { type: "sine" },
        envelope: { attack: 0.002, decay: 1.8, sustain: 0, release: 1.4 },
        modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0, release: 0.4 },
        volume: -16,
      } as never),
    );
    this.vibes.maxPolyphony = 16;
    this.bass = own(
      new T.MonoSynth({
        oscillator: { type: "triangle" },
        envelope: { attack: 0.02, decay: 0.3, sustain: 0.6, release: 0.5 },
        filter: { Q: 1, type: "lowpass", rolloff: -24 },
        filterEnvelope: { attack: 0.02, decay: 0.2, sustain: 0.4, release: 0.5, baseFrequency: 120, octaves: 2 },
        volume: -6,
      }),
    );
    this.kick = own(
      new T.MembraneSynth({
        pitchDecay: 0.04,
        octaves: 5,
        envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.1 },
        volume: -4,
      }),
    );
    const snareFilt = own(new T.Filter(5200, "lowpass"));
    this.snare = own(new T.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.002, decay: 0.16, sustain: 0, release: 0.05 }, volume: -12 }));
    const hatFilt = own(new T.Filter(7000, "highpass"));
    this.hat = own(new T.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 }, volume: -22 }));
    const crackleFilt = own(new T.Filter(2500, "highpass"));
    this.crackle = own(new T.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.0005, decay: 0.012, sustain: 0, release: 0.005 }, volume: -34 }));
    this.hiss = own(new T.Noise("pink"));
    const hissFilt = own(new T.Filter(1800, "highpass"));
    this.hissGain = own(new T.Gain(0.006));

    // keys: tine -> chorus -> tremolo -> bus ; drums direct (dry) into the tape stage
    this.keys.chain(chorus, trem, keysBus);
    const padFilt = own(new T.Filter(1400, "lowpass"));
    this.pad.chain(padFilt, keysBus);
    this.piano.connect(keysBus);
    this.nylon.connect(keysBus);
    this.chip.connect(keysBus);
    this.vibes.chain(trem, keysBus);
    this.bass.connect(keysBus);
    this.kick.connect(drumBus);
    this.snare.chain(snareFilt, drumBus);
    this.hat.chain(hatFilt, drumBus);
    this.crackle.chain(crackleFilt, drumBus);
    this.hiss.chain(hissFilt, this.hissGain, drumBus);
    // tape stage: wow -> flutter -> lowpass -> out ; plus reverb send of the keys
    keysBus.connect(this.reverb);
    this.reverb.connect(this.lp);
    keysBus.connect(wow);
    drumBus.connect(wow);
    wow.chain(flutter, this.lp, this.out);
    this.out.connect(bus.musicIn);

    await this.reverb.ready;
    this.applyStyle(resolveStyle(readStyleInput(this.mood)), false);
    this.unsub = useBridge.subscribe(() => {
      const next = resolveStyle(readStyleInput(this.mood));
      if (next.dark !== this.style.dark || next.rainy !== this.style.rainy) this.applyStyle(next, true);
    });
  }

  private applyStyle(next: Style, ramp: boolean) {
    this.style = next;
    if (!this.T) return;
    try {
      this.bass.oscillator.type = next.instrument === "chip" ? "square" : "triangle";
    } catch {}
    const t = ramp ? 4 : 0;
    this.lp.frequency.rampTo(next.cutoff, t);
    this.reverb.wet.rampTo(next.reverb, t);
  }

  async play() {
    await this.load();
    if (this.disposed || !this.bus || !this.T) return;
    const ctx = this.bus.ctx;
    if (ctx.state !== "running") await ctx.resume().catch(() => {});
    if (this.isPlaying) return;
    this.isPlaying = true;
    const clk = useSongClock.getState();
    if (clk.pausedAt) useSongClock.setState({ startedAt: clk.startedAt + (Date.now() - clk.pausedAt), pausedAt: null });
    this.hiss.start();
    this.out.gain.cancelScheduledValues(0);
    this.out.gain.rampTo(this.volume, 0.6);
    this.nextTime = ctx.currentTime + 0.1;
    this.step = 0;
    // resuming carries on the same song (from the top of its current section)
    this.bar = 0;
    this.prog = null;
    this.cycle = Math.max(-1, this.cycle - 1);
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
    this.playing$.emit(true);
  }

  pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    useSongClock.setState({ pausedAt: Date.now() });
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.out.gain.rampTo(0, 0.35);
    const keys = this.keys;
    const hiss = this.hiss;
    setTimeout(() => {
      if (this.disposed) return;
      try {
        keys.releaseAll();
        if (!this.isPlaying) hiss.stop();
      } catch {}
    }, 450);
    this.playing$.emit(false);
  }

  /** a fresh seed whose song isn't named like the current one (so "next" is visibly next) */
  private freshSeed() {
    const now = songName(this.mood, this.seed);
    for (let i = 0; i < 20; i++) {
      const s = (Math.random() * 2 ** 32) >>> 0;
      if (songName(this.mood, s) !== now) return s;
    }
    return (this.seed + 1) >>> 0;
  }

  /** the next song, from the next downbeat (dips the level first so it doesn't lurch) */
  next() {
    this.history.push(this.seed);
    this.switchTo(this.freshSeed());
  }
  /** back to the song before (or the start of this one, if it's the first) */
  prev() {
    this.switchTo(this.history.pop() ?? this.seed);
  }
  private switchTo(seed: number) {
    if (!this.isPlaying || !this.T) {
      this.startSong(seed);
      return;
    }
    this.out.gain.rampTo(this.volume * 0.35, 0.25);
    this.pending = seed;
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.T && this.isPlaying) this.out.gain.rampTo(this.volume, 0.1);
  }

  /** a new style starts a new song in it, on the next downbeat */
  setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    if (this.T) this.applyStyle(resolveStyle(readStyleInput(m)), true);
    this.history.push(this.seed);
    this.switchTo((Math.random() * 2 ** 32) >>> 0);
    if (!this.isPlaying) this.track$.emit({ title: songName(m, this.seed), artist: tr("music")("engine.generatedBy"), artwork: songCover(m, this.seed) });
  }

  /* ------------------------------ scheduler ------------------------------ */

  private tick() {
    if (!this.bus || !this.isPlaying) return;
    const ctx = this.bus.ctx;
    // after a long stall (tab throttled) don't burst-play the backlog
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    const ahead = lookahead();
    while (this.nextTime < ctx.currentTime + ahead) {
      this.scheduleStep(this.nextTime);
      this.nextTime += 60 / this.bpm / 4;
      this.total++;
      if (++this.step >= 16) {
        this.step = 0;
        this.bar++;
      }
    }
  }

  /** Start a song from its seed: the progression, voicings and fills all follow from it. */
  private startSong(seed: number) {
    this.songStarted = true;
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.arr = arrangeSong(resolveStyle(readStyleInput(this.mood)), this.mood, this.rng);
    this.cycle = -1;
    this.prog = null;
    this.bar = 0;
    this.lastVoicing = null;
  }

  private newProgression() {
    // one pass through the form is a song; then the next one begins
    if (this.cycle + 1 >= SONG_SECTIONS) {
      this.history.push(this.seed);
      this.startSong(this.freshSeed());
    }
    const style = resolveStyle(readStyleInput(this.mood));
    if (!this.arr) this.arr = arrangeSong(style, this.mood, this.rng);
    this.applyStyle(style, true);
    this.bpm = pickBpm(style, this.rng);
    this.prog = generateProgression(style, this.mood, this.rng, this.prog?.key);
    this.bar = 0;
    this.lastVoicing = null;
    this.cycle++;
    this.section = sectionOf(this.cycle);
    if (this.cycle === 0) {
      const barSec = (60 / this.bpm) * 4;
      useSongClock.setState({ startedAt: Date.now(), length: SONG_SECTIONS * 8 * barSec, pausedAt: null });
    }
    this.track$.emit({
      title: songName(this.mood, this.seed),
      artist: `${style.label} · ${keyLabel(this.arr?.keys ?? style.instrument)}${style.drums !== "none" && this.arr ? ` · ${grooveLabel(this.arr.drums)}` : ""} · ${this.prog.chords[0].symbol}`,
      artwork: songCover(this.mood, this.seed),
      license: "Generated live (ideas: meel-hd/lofi-engine, MIT)",
    });
  }

  private scheduleStep(t0: number) {
    if (!this.T) return;
    // a song change (next / previous / new style) lands on a downbeat, after a short dip
    if (this.step === 0 && this.pending !== null) {
      const seed = this.pending;
      this.pending = null;
      this.startSong(seed);
      this.out.gain.cancelScheduledValues(t0);
      this.out.gain.setValueAtTime(this.volume * 0.35, t0);
      this.out.gain.linearRampToValueAtTime(this.volume, t0 + 1.2);
    }
    if (this.step === 0 && (this.bar >= 8 || !this.prog)) this.newProgression();
    const prog = this.prog!;
    const style = this.style;
    const stepDur = 60 / this.bpm / 4;
    const barDur = stepDur * 16;
    const human = () => (this.rng() - 0.5) * 0.012;
    const t = Math.max(t0 + swingOffset(this.step, style.swing) * stepDur + human(), t0);
    const chord = prog.chords[prog.barChord[this.bar]];
    const s = this.step;

    const sec = this.section;
    if (!this.arr) this.arr = arrangeSong(style, this.mood, this.rng);
    const arr = this.arr;
    const inst = { rhodes: this.keys, piano: this.piano, pad: this.pad, nylon: this.nylon, chip: this.chip, vibes: this.vibes }[style.pattern === "block" ? arr.keys : style.instrument];
    if (s === 0) {
      // drums sit out the intro and the break; the B section plays more fills
      this.drums = sec === "intro" || sec === "break" ? null : drumBar(style, this.rng, arr.drums);
      this.lastVoicing = voiceChord(chord, this.lastVoicing, this.rng);
      // the motif carries the A/B sections; free fills fill the rest (and colour the B section)
      const fill = style.fillChance * (sec === "b" ? 0.8 : sec === "intro" ? 0.4 : sec === "a" ? 0.25 : 1);
      this.fillPending = this.rng() < fill ? generateFill(chord, this.rng, this.mood === "jazzy" || this.mood === "chiptune") : null;
    }
    const v = this.lastVoicing ?? voiceChord(chord, null, this.rng);

    // harmony, played the way the style plays it
    switch (style.pattern) {
      case "block":
        if (s === 0) inst.triggerAttackRelease(v.map(mtof), barDur * 0.92, t, 0.5 + this.rng() * 0.15);
        else if ((s === 6 || s === 10) && this.rng() < (this.mood === "sleepy" ? 0.1 : 0.4)) inst.triggerAttackRelease(v.map(mtof), stepDur * 3, t, 0.3 + this.rng() * 0.15);
        break;
      case "arp": {
        const chip = style.instrument === "chip";
        const n = arpNote(v, s, chip);
        if (n !== null) inst.triggerAttackRelease(mtof(n + (chip ? 12 : 0)), stepDur * (chip ? 0.9 : 3), t, chip ? 0.5 : 0.35 + this.rng() * 0.2);
        // the piano's left hand: a low open fifth on the downbeat
        if (!chip && s === 0) inst.triggerAttackRelease([mtof(bassNote(chord) + 12), mtof(bassNote(chord) + 19)], barDur * 0.9, t, 0.35);
        break;
      }
      case "pad": {
        if (s === 0 && this.bar % 2 === 0) inst.triggerAttackRelease(v.map(mtof), barDur * 2.1, t, 0.5);
        // Eno-style: three bell tones on loops of 7, 11 and 13 bars (plus an offset) — they
        // drift in and out of phase, so the same combination practically never comes back
        if (sec !== "intro")
          for (const [bars, off, degree] of [
            [7, 3, 0],
            [11, 9, 2],
            [13, 6, 4],
          ] as const)
            if (this.total % (bars * 16 + 5) === off * 16) this.piano.triggerAttackRelease(mtof(motifMidi(chord, degree, 79)), barDur * 1.5, t, 0.28 + this.rng() * 0.1);
        break;
      }
      case "comp":
        if (COMP_STEPS.includes(s) && !(sec === "intro" && s !== 0)) inst.triggerAttackRelease(v.map(mtof), stepDur * 1.6, t, s === 0 ? 0.6 : 0.42 + this.rng() * 0.1);
        break;
    }

    // bass
    const root = mtof(bassNote(chord));
    const fifth = mtof(bassNote(chord) + 7);
    if (style.pattern === "pad") {
      if (s === 0 && this.bar % 2 === 0 && sec !== "intro") this.bass.triggerAttackRelease(root, barDur * 1.8, t, 0.45);
    } else if (style.kit === "bossa") {
      if (s === 0 || s === 8) this.bass.triggerAttackRelease(root, stepDur * 5, t, 0.75);
      else if ((s === 6 || s === 14) && sec !== "intro") this.bass.triggerAttackRelease(fifth, stepDur * 2, t, 0.55);
    } else if (style.instrument === "chip") {
      if (s % 2 === 0 && sec !== "intro") this.bass.triggerAttackRelease(s % 4 === 0 ? root : fifth, stepDur * 1.6, t, 0.55);
    } else if (style.pattern === "arp") {
      // piano carries its own bass
    } else if (arr.bass === "walking" && sec !== "intro") {
      if (s % 4 === 0) {
        const nextChord = prog.chords[prog.barChord[(this.bar + 1) % prog.barChord.length]];
        this.bass.triggerAttackRelease(mtof(walkingNote(chord, nextChord, s / 4, this.rng)), stepDur * 3.6, t, s === 0 ? 0.8 : 0.62);
      }
    } else if (arr.bass === "octave" && (s === 6 || s === 14)) {
      this.bass.triggerAttackRelease(mtof(bassNote(chord) + 12), stepDur * 2, t, 0.55);
    } else if (s === 0) this.bass.triggerAttackRelease(root, stepDur * 6, t, 0.8);
    else if (s === 10 && this.rng() < 0.55) {
      this.bass.triggerAttackRelease(mtof(bassNote(chord) + (this.rng() < 0.5 ? 7 : 12)), stepDur * 3, t, 0.6);
    }

    // the song's motif: in the A sections as written, in the B section a step higher
    if ((sec === "a" || sec === "b") && style.pattern !== "pad") {
      const at = (this.bar % 2) * 16 + s;
      const lead = style.instrument === "chip" ? this.chip : arr.keys === "pad" ? this.piano : inst;
      for (const n of arr.motif)
        if (n.step === at) lead.triggerAttackRelease(mtof(motifMidi(chord, n.degree + (sec === "b" ? 1 : 0)) + (style.instrument === "chip" ? 12 : 0)), n.len * stepDur * 0.95, t, n.vel);
    }

    // melody: the lead instrument (pads ring a piano bell over the swell)
    if (this.fillPending) {
      const lead = style.pattern === "pad" ? this.piano : style.instrument === "nylon" ? this.nylon : inst;
      for (const n of this.fillPending)
        if (n.step === s) lead.triggerAttackRelease(mtof(n.midi + (style.pattern === "pad" ? 12 : 0)), n.len * stepDur * 0.95, t, n.vel * (style.pattern === "pad" ? 0.6 : 1));
    }

    // drums
    const d = this.drums;
    if (d) {
      if (d.kick[s]) this.kick.triggerAttackRelease(style.kit === "chip" ? "C2" : "C1", style.kit === "chip" ? 0.08 : 0.2, t, d.kick[s] * (0.8 + this.rng() * 0.2));
      if (d.snare[s]) this.snare.triggerAttackRelease(style.kit === "bossa" ? 0.03 : 0.15, t, d.snare[s]);
      if (d.hat[s]) this.hat.triggerAttackRelease(style.kit === "bossa" ? 0.02 : 0.04, t, d.hat[s] * (0.7 + this.rng() * 0.3));
    }

    // vinyl crackle
    if (style.instrument !== "chip" && this.rng() < 0.18) this.crackle.triggerAttackRelease(0.01, t + this.rng() * stepDur, 0.5 + this.rng() * 0.5);
  }

  private fillPending: ReturnType<typeof generateFill> | null = null;

  dispose() {
    this.disposed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.isPlaying = false;
    this.unsub?.();
    try {
      this.out?.disconnect();
    } catch {}
    for (const n of this.nodes) {
      try {
        n.dispose();
      } catch {}
    }
    this.nodes = [];
    this.track$.clear();
    this.playing$.clear();
  }
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

export function createGenerative(env: SourceEnv): MusicSource {
  return new GenerativeSource(env);
}
