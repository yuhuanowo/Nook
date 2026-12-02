/**
 * Pure music-theory + style logic for the generative lo-fi source.
 * Ideas (degree-graph chord progressions, randomised voicings) adapted from
 * meel-hd/lofi-engine (MIT, (c) 2025 Mehdi El Oualy) — see public/music/CREDITS.md.
 * Everything here takes an injectable rng so it is deterministic under test.
 */
import type { Mood } from "../../types";

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(arr: readonly T[], rng: Rng): T => arr[Math.floor(rng() * arr.length)];

/* ------------------------------ style mapping ------------------------------ */

export interface StyleInput {
  mood: Mood;
  /** effective rain 0..1 (weather ∪ rain slider) */
  rain: number;
  night: boolean;
}

export interface Style {
  dark: boolean;
  rainy: boolean;
  bpmMin: number;
  bpmMax: number;
  swing: number; // 0..0.5 delay of off-beat 16ths (fraction of a step)
  drums: "full" | "soft" | "none";
  /** reverb wet 0..1 */
  reverb: number;
  /** master lowpass Hz */
  cutoff: number;
  /** probability of a melodic fill per bar */
  fillChance: number;
  label: string;
}

export const RAIN_THRESHOLD = 0.5;

export function resolveStyle({ mood, rain, night }: StyleInput): Style {
  const rainy = rain >= RAIN_THRESHOLD;
  const dark = rainy || night;
  const base: Record<Mood, Omit<Style, "dark" | "rainy" | "label">> = {
    chill: { bpmMin: 78, bpmMax: 86, swing: 0.2, drums: "full", reverb: 0.25, cutoff: 3200, fillChance: 0.35 },
    jazzy: { bpmMin: 80, bpmMax: 88, swing: 0.32, drums: "full", reverb: 0.22, cutoff: 4200, fillChance: 0.6 },
    sleepy: { bpmMin: 70, bpmMax: 74, swing: 0.15, drums: "soft", reverb: 0.45, cutoff: 2000, fillChance: 0.15 },
  };
  const b = { ...base[mood] };
  if (dark) {
    b.bpmMin = Math.max(70, b.bpmMin - 6);
    b.bpmMax = Math.max(b.bpmMin, b.bpmMax - 6);
    b.reverb = Math.min(0.8, b.reverb + 0.2 + (rainy ? 0.1 : 0));
    b.cutoff = Math.round(b.cutoff * 0.7);
    b.fillChance *= 0.8;
  }
  const label = rainy ? "Rainy" : night ? "Midnight" : { chill: "Chill", jazzy: "Jazzy", sleepy: "Sleepy" }[mood];
  return { dark, rainy, ...b, label };
}

export function pickBpm(style: Style, rng: Rng): number {
  return Math.round(style.bpmMin + rng() * (style.bpmMax - style.bpmMin));
}

/* -------------------------------- chords ---------------------------------- */

export type Quality = "maj7" | "maj9" | "m7" | "m9" | "m11" | "7" | "9" | "13" | "m7b5" | "7b9" | "6/9";

/** intervals in semitones above the root, bass-note first */
export const QUALITY_INTERVALS: Record<Quality, number[]> = {
  maj7: [0, 4, 7, 11],
  maj9: [0, 4, 7, 11, 14],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  m11: [0, 3, 7, 10, 14, 17],
  "7": [0, 4, 7, 10],
  "9": [0, 4, 7, 10, 14],
  "13": [0, 4, 10, 14, 21],
  m7b5: [0, 3, 6, 10],
  "7b9": [0, 4, 7, 10, 13],
  "6/9": [0, 4, 7, 9, 14],
};

const QUALITY_SUFFIX: Record<Quality, string> = {
  maj7: "maj7", maj9: "maj9", m7: "m7", m9: "m9", m11: "m11", "7": "7", "9": "9",
  "13": "13", m7b5: "m7b5", "7b9": "7b9", "6/9": "6/9",
};

const NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export interface Chord {
  /** pitch class 0..11 */
  root: number;
  quality: Quality;
  /** bars this chord lasts */
  bars: number;
  symbol: string;
}

export function chordSymbol(root: number, q: Quality): string {
  const n = NOTE_NAMES[((root % 12) + 12) % 12];
  // compact lead-sheet style: "Dm9" rather than "Dm9"; minors drop the 'm' from m7b5 => "Dm7b5"
  return `${n}${QUALITY_SUFFIX[q]}`;
}

/** [semitones above tonic, quality, bars] */
type Step = readonly [number, Quality, number];

const MAJOR_TEMPLATES: readonly (readonly Step[])[] = [
  [[2, "m9", 2], [7, "13", 2], [0, "maj9", 2], [9, "m7", 2]], // ii–V–I–vi
  [[0, "maj9", 2], [9, "m7", 2], [2, "m9", 2], [7, "9", 2]], // I–vi–ii–V
  [[4, "m7", 2], [9, "m7", 2], [2, "m9", 2], [7, "13", 2]], // iii–vi–ii–V
  [[5, "maj7", 2], [4, "m7", 2], [2, "m9", 2], [0, "maj9", 2]], // IV–iii–ii–I
  [[2, "m7", 1], [7, "7", 1], [0, "maj7", 2], [5, "maj9", 2], [7, "13", 2]], // ii–V–I–IV–V
  [[0, "6/9", 2], [5, "maj9", 2], [4, "m7", 2], [9, "m9", 2]],
];

const DARK_TEMPLATES: readonly (readonly Step[])[] = [
  [[0, "m9", 2], [5, "m7", 2], [10, "9", 2], [3, "maj9", 2]], // i–iv–bVII–bIII
  [[2, "m7b5", 2], [7, "7b9", 2], [0, "m9", 4]], // iiø–V7b9–i
  [[0, "m7", 2], [8, "maj9", 2], [2, "m7b5", 2], [7, "7b9", 2]], // i–bVI–iiø–V
  [[0, "m11", 2], [10, "13", 2], [8, "maj7", 2], [7, "7b9", 2]],
  [[0, "m9", 2], [8, "maj7", 2], [3, "maj9", 2], [10, "9", 2]],
];

const SLEEPY_TEMPLATES: readonly (readonly Step[])[] = [
  [[0, "maj9", 4], [5, "maj7", 4]],
  [[0, "6/9", 2], [9, "m9", 2], [5, "maj9", 2], [0, "maj9", 2]],
  [[9, "m9", 4], [5, "maj9", 4]],
];

const SLEEPY_DARK: readonly (readonly Step[])[] = [
  [[0, "m9", 4], [8, "maj7", 4]],
  [[0, "m11", 4], [3, "maj9", 4]],
];

export const PROGRESSION_BARS = 8;

/** Keys (tonic pitch class) that sit comfortably for Rhodes: C F Bb Eb G D A */
const KEYS = [0, 5, 10, 3, 7, 2, 9];

export interface Progression {
  key: number;
  chords: Chord[];
  /** one entry per bar: index into `chords` */
  barChord: number[];
  dark: boolean;
}

export function generateProgression(style: Style, mood: Mood, rng: Rng, prevKey?: number): Progression {
  const pool =
    mood === "sleepy"
      ? style.dark ? SLEEPY_DARK : SLEEPY_TEMPLATES
      : style.dark ? DARK_TEMPLATES : MAJOR_TEMPLATES;
  const tpl = pick(pool, rng);
  const key = prevKey !== undefined && rng() < 0.6 ? prevKey : pick(KEYS, rng);
  const chords: Chord[] = [];
  const barChord: number[] = [];
  let total = 0;
  for (const [semi, q, bars] of tpl) {
    if (total >= PROGRESSION_BARS) break;
    const b = Math.min(bars, PROGRESSION_BARS - total);
    const root = (key + semi) % 12;
    chords.push({ root, quality: q, bars: b, symbol: chordSymbol(root, q) });
    for (let i = 0; i < b; i++) barChord.push(chords.length - 1);
    total += b;
  }
  // pad (templates that sum short) by repeating last chord
  while (barChord.length < PROGRESSION_BARS) barChord.push(chords.length - 1);
  return { key, chords, barChord, dark: style.dark };
}

export function trackName(style: Style, first: Chord): string {
  return `Nook Radio · ${style.label} ${first.symbol}`;
}

/* ------------------------------- voicings --------------------------------- */

/** Rootless-ish Rhodes voicing, voice-led from the previous one. Returns sorted MIDI notes. */
export function voiceChord(chord: Chord, prev: number[] | null, rng: Rng): number[] {
  const ivs = QUALITY_INTERVALS[chord.quality];
  // drop the root (bass plays it); keep 3rd, 5th, 7th, extensions
  const tones = ivs.slice(1).map((i) => (chord.root + i) % 12);
  const size = Math.min(tones.length, rng() < 0.5 ? 3 : 4);
  const chosen = [...tones].sort(() => rng() - 0.5).slice(0, size);
  // always keep the 3rd and 7th colour tones if present
  for (const must of [tones[0], tones[2]]) if (must !== undefined && !chosen.includes(must)) chosen[0] = must;
  const centre = prev && prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 60;
  const notes = [...new Set(chosen)].map((pc) => {
    // MIDI note with pitch class pc nearest to centre
    let m = pc + 12 * Math.round((centre - pc) / 12);
    while (m < 52) m += 12;
    while (m > 72) m -= 12;
    return m;
  });
  return [...new Set(notes)].sort((a, b) => a - b);
}

export function bassNote(chord: Chord): number {
  let m = 36 + chord.root; // C2..B2
  if (m > 47) m -= 12;
  return m;
}

/* ------------------------------- melody fill ------------------------------ */

export interface FillNote {
  /** 16th-step within the bar 0..15 */
  step: number;
  midi: number;
  /** length in steps */
  len: number;
  vel: number;
}

export function generateFill(chord: Chord, rng: Rng, jazzy: boolean): FillNote[] {
  const ivs = QUALITY_INTERVALS[chord.quality];
  const pcs = [...new Set([...ivs, 14, 9].map((i) => (chord.root + i) % 12))];
  const count = 2 + Math.floor(rng() * (jazzy ? 5 : 3));
  const startStep = 4 + Math.floor(rng() * 6);
  const out: FillNote[] = [];
  let step = startStep;
  let last = 72 + Math.floor(rng() * 5) - 2;
  for (let i = 0; i < count && step < 16; i++) {
    const pc = pick(pcs, rng);
    let m = pc + 12 * Math.round((last - pc) / 12);
    while (m < 66) m += 12;
    while (m > 84) m -= 12;
    last = m;
    const len = pick([1, 2, 2, 3, 4], rng);
    out.push({ step, midi: m, len, vel: 0.35 + rng() * 0.3 });
    step += len + (rng() < 0.4 ? 1 : 0);
  }
  return out;
}

/* ---------------------------------- drums --------------------------------- */

export interface DrumBar {
  kick: number[]; // 16 velocities (0 = off)
  snare: number[];
  hat: number[];
}

export function drumBar(style: Style, rng: Rng): DrumBar {
  const z = () => new Array<number>(16).fill(0);
  const d: DrumBar = { kick: z(), snare: z(), hat: z() };
  if (style.drums === "none") return d;
  d.kick[0] = 1;
  if (rng() < 0.6) d.kick[7] = 0.6;
  if (rng() < 0.5) d.kick[10] = 0.8;
  if (rng() < 0.2) d.kick[14] = 0.5;
  d.snare[4] = 0.8;
  d.snare[12] = 0.85;
  if (rng() < 0.2) d.snare[15] = 0.3; // ghost
  for (let s = 0; s < 16; s += 2) {
    d.hat[s] = s % 4 === 0 ? 0.55 : 0.35;
    if (rng() < 0.12) d.hat[s + 1] = 0.2;
    if (rng() < 0.08) d.hat[s] = 0; // dropped hat
  }
  if (style.drums === "soft") {
    d.snare.fill(0);
    d.hat.fill(0);
    d.kick = d.kick.map((v, i) => (i === 0 || i === 10 ? v * 0.6 : 0));
  }
  return d;
}

/** Swing offset in steps for a 16th index (odd 16ths are late). */
export function swingOffset(step: number, swing: number): number {
  return step % 2 === 1 ? swing : 0;
}
