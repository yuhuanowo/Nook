/**
 * Endless lo-fi generator on the shared AudioContext (Tone.js 15 nodes, own
 * look-ahead scheduler so we don't fight other users of Tone.Transport).
 * Ideas adapted from meel-hd/lofi-engine (MIT, (c) 2025 Mehdi El Oualy).
 */
import type * as ToneNS from "tone";
import { useBridge } from "@/engines/bridge/store";
import { daylight, DEFAULT_LOCATION, effectiveTime, effectiveWeather, skyAt } from "@/engines/bridge/derive";
import { Emitter, type Mood, type MusicBus, type MusicSource, type SourceEnv, type Track } from "../../types";
import {
  bassNote, drumBar, generateFill, generateProgression, mulberry32, pickBpm, resolveStyle, swingOffset,
  trackName, voiceChord, type DrumBar, type Progression, type Style,
} from "./theory";

type ToneModule = typeof ToneNS;

const LOOKAHEAD = 0.5; // s scheduled ahead
const TICK_MS = 120;

export function readStyleInput(mood: Mood) {
  const s = useBridge.getState();
  const rain = effectiveWeather(s).rain;
  const loc = s.location ?? DEFAULT_LOCATION;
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
  private bar = 0;
  private bpm = 80;
  private style: Style = resolveStyle({ mood: "chill", rain: 0, night: false });
  private prog: Progression | null = null;
  private drums: DrumBar | null = null;
  private lastVoicing: number[] | null = null;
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
        pitchDecay: 0.04, octaves: 5,
        envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.1 },
        volume: -4,
      }),
    );
    const snareFilt = own(new T.Filter(5200, "lowpass"));
    this.snare = own(
      new T.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.002, decay: 0.16, sustain: 0, release: 0.05 }, volume: -12 }),
    );
    const hatFilt = own(new T.Filter(7000, "highpass"));
    this.hat = own(
      new T.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 }, volume: -22 }),
    );
    const crackleFilt = own(new T.Filter(2500, "highpass"));
    this.crackle = own(
      new T.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.0005, decay: 0.012, sustain: 0, release: 0.005 }, volume: -34 }),
    );
    this.hiss = own(new T.Noise("pink"));
    const hissFilt = own(new T.Filter(1800, "highpass"));
    this.hissGain = own(new T.Gain(0.006));

    // keys: tine -> chorus -> tremolo -> bus ; drums direct (dry) into the tape stage
    this.keys.chain(chorus, trem, keysBus);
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
    this.hiss.start();
    this.out.gain.cancelScheduledValues(0);
    this.out.gain.rampTo(this.volume, 0.6);
    this.nextTime = ctx.currentTime + 0.1;
    this.step = 0;
    this.bar = 0;
    this.prog = null;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
    this.playing$.emit(true);
  }

  pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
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

  /** skip: start a fresh progression at the next bar */
  next() {
    if (!this.isPlaying) return;
    this.bar = 0;
    this.step = 0;
    this.prog = null;
  }
  prev() {
    this.next();
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.T && this.isPlaying) this.out.gain.rampTo(this.volume, 0.1);
  }

  setMood(m: Mood) {
    this.mood = m;
    if (this.T) this.applyStyle(resolveStyle(readStyleInput(m)), true);
    if (this.isPlaying) this.next();
  }

  /* ------------------------------ scheduler ------------------------------ */

  private tick() {
    if (!this.bus || !this.isPlaying) return;
    const ctx = this.bus.ctx;
    // after a long stall (tab throttled) don't burst-play the backlog
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD) {
      this.scheduleStep(this.nextTime);
      this.nextTime += 60 / this.bpm / 4;
      if (++this.step >= 16) {
        this.step = 0;
        this.bar++;
      }
    }
  }

  private newProgression() {
    const style = resolveStyle(readStyleInput(this.mood));
    this.applyStyle(style, true);
    this.bpm = pickBpm(style, this.rng);
    this.prog = generateProgression(style, this.mood, this.rng, this.prog?.key);
    this.bar = 0;
    this.lastVoicing = null;
    this.track$.emit({
      title: trackName(style, this.prog.chords[0]),
      artist: "Nook 生成",
      license: "Generated live (ideas: meel-hd/lofi-engine, MIT)",
    });
  }

  private scheduleStep(t0: number) {
    if (!this.T) return;
    if (this.step === 0 && (this.bar >= 8 || !this.prog)) this.newProgression();
    const prog = this.prog!;
    const style = this.style;
    const stepDur = 60 / this.bpm / 4;
    const barDur = stepDur * 16;
    const human = () => (this.rng() - 0.5) * 0.012;
    const t = Math.max(t0 + swingOffset(this.step, style.swing) * stepDur + human(), t0);
    const chord = prog.chords[prog.barChord[this.bar]];
    const s = this.step;

    if (s === 0) {
      this.drums = drumBar(style, this.rng);
      const v = voiceChord(chord, this.lastVoicing, this.rng);
      this.lastVoicing = v;
      this.keys.triggerAttackRelease(v.map(mtof), barDur * 0.92, t, 0.5 + this.rng() * 0.15);
      if (this.rng() < style.fillChance) this.fillPending = generateFill(chord, this.rng, this.mood === "jazzy");
      else this.fillPending = null;
    } else if ((s === 6 || s === 10) && this.rng() < (this.mood === "sleepy" ? 0.1 : 0.4)) {
      // syncopated re-hit
      const v = this.lastVoicing ?? voiceChord(chord, null, this.rng);
      this.keys.triggerAttackRelease(v.map(mtof), stepDur * 3, t, 0.3 + this.rng() * 0.15);
    }

    // bass
    if (s === 0) this.bass.triggerAttackRelease(mtof(bassNote(chord)), stepDur * 6, t, 0.8);
    else if (s === 10 && this.rng() < 0.55) {
      this.bass.triggerAttackRelease(mtof(bassNote(chord) + (this.rng() < 0.5 ? 7 : 12)), stepDur * 3, t, 0.6);
    }

    // melodic fill
    if (this.fillPending) {
      for (const n of this.fillPending)
        if (n.step === s) this.keys.triggerAttackRelease(mtof(n.midi), n.len * stepDur * 0.95, t, n.vel);
    }

    // drums
    const d = this.drums;
    if (d) {
      if (d.kick[s]) this.kick.triggerAttackRelease("C1", 0.2, t, d.kick[s] * (0.8 + this.rng() * 0.2));
      if (d.snare[s]) this.snare.triggerAttackRelease(0.15, t, d.snare[s]);
      if (d.hat[s]) this.hat.triggerAttackRelease(0.04, t, d.hat[s] * (0.7 + this.rng() * 0.3));
    }

    // vinyl crackle
    if (this.rng() < 0.18) this.crackle.triggerAttackRelease(0.01, t + this.rng() * stepDur, 0.5 + this.rng() * 0.5);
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
