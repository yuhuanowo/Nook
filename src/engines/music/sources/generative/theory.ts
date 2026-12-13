import { tr } from "@/i18n/translator";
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

const pick = <T>(arr: readonly T[], rng: Rng): T => arr[Math.floor(rng() * arr.length)];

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
  /** what plays the harmony */
  instrument: "rhodes" | "piano" | "pad" | "nylon" | "chip";
  /** how the harmony is played: held block chords, arpeggios, long pads, or bossa comping */
  pattern: "block" | "arp" | "pad" | "comp";
  /** drum kit feel */
  kit: "lofi" | "bossa" | "chip";
}

export const RAIN_THRESHOLD = 0.5;

export function resolveStyle({ mood, rain, night }: StyleInput): Style {
  const rainy = rain >= RAIN_THRESHOLD;
  const dark = rainy || night;
  const base: Record<Mood, Omit<Style, "dark" | "rainy" | "label">> = {
    chill: { bpmMin: 78, bpmMax: 86, swing: 0.2, drums: "full", reverb: 0.25, cutoff: 3200, fillChance: 0.35, instrument: "rhodes", pattern: "block", kit: "lofi" },
    jazzy: { bpmMin: 80, bpmMax: 88, swing: 0.32, drums: "full", reverb: 0.22, cutoff: 4200, fillChance: 0.6, instrument: "rhodes", pattern: "block", kit: "lofi" },
    sleepy: { bpmMin: 70, bpmMax: 74, swing: 0.15, drums: "soft", reverb: 0.45, cutoff: 2000, fillChance: 0.15, instrument: "rhodes", pattern: "block", kit: "lofi" },
    piano: { bpmMin: 66, bpmMax: 76, swing: 0.08, drums: "none", reverb: 0.4, cutoff: 5200, fillChance: 0.45, instrument: "piano", pattern: "arp", kit: "lofi" },
    ambient: { bpmMin: 60, bpmMax: 66, swing: 0, drums: "none", reverb: 0.7, cutoff: 2600, fillChance: 0.25, instrument: "pad", pattern: "pad", kit: "lofi" },
    bossa: { bpmMin: 120, bpmMax: 132, swing: 0.05, drums: "full", reverb: 0.2, cutoff: 5000, fillChance: 0.4, instrument: "nylon", pattern: "comp", kit: "bossa" },
    chiptune: { bpmMin: 92, bpmMax: 104, swing: 0, drums: "full", reverb: 0.12, cutoff: 6500, fillChance: 0.55, instrument: "chip", pattern: "arp", kit: "chip" },
  };
  const b = { ...base[mood] };
  if (dark) {
    b.bpmMin = Math.max(70, b.bpmMin - 6);
    b.bpmMax = Math.max(b.bpmMin, b.bpmMax - 6);
    b.reverb = Math.min(0.8, b.reverb + 0.2 + (rainy ? 0.1 : 0));
    b.cutoff = Math.round(b.cutoff * 0.7);
    b.fillChance *= 0.8;
  }
  const name: Record<Mood, string> = { chill: "Chill", jazzy: "Jazzy", sleepy: "Sleepy", piano: "Piano", ambient: "Ambient", bossa: "Bossa", chiptune: "8-bit" };
  // the weather colours the name only for the lofi moods; the others keep their own
  const label = mood === "chill" || mood === "sleepy" ? (rainy ? "Rainy" : night ? "Midnight" : name[mood]) : `${rainy ? "Rainy " : night ? "Midnight " : ""}${name[mood]}`;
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
  maj7: "maj7",
  maj9: "maj9",
  m7: "m7",
  m9: "m9",
  m11: "m11",
  "7": "7",
  "9": "9",
  "13": "13",
  m7b5: "m7b5",
  "7b9": "7b9",
  "6/9": "6/9",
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
  [
    [2, "m9", 2],
    [7, "13", 2],
    [0, "maj9", 2],
    [9, "m7", 2],
  ], // ii–V–I–vi
  [
    [0, "maj9", 2],
    [9, "m7", 2],
    [2, "m9", 2],
    [7, "9", 2],
  ], // I–vi–ii–V
  [
    [4, "m7", 2],
    [9, "m7", 2],
    [2, "m9", 2],
    [7, "13", 2],
  ], // iii–vi–ii–V
  [
    [5, "maj7", 2],
    [4, "m7", 2],
    [2, "m9", 2],
    [0, "maj9", 2],
  ], // IV–iii–ii–I
  [
    [2, "m7", 1],
    [7, "7", 1],
    [0, "maj7", 2],
    [5, "maj9", 2],
    [7, "13", 2],
  ], // ii–V–I–IV–V
  [
    [0, "6/9", 2],
    [5, "maj9", 2],
    [4, "m7", 2],
    [9, "m9", 2],
  ],
  // more colours: borrowed chords, neo-soul moves, modal vamps
  [
    [5, "maj9", 2],
    [5, "m9", 2],
    [0, "maj9", 2],
    [9, "m7", 2],
  ], // IV–iv–I–vi (minor plagal)
  [
    [0, "maj9", 2],
    [10, "9", 2],
    [5, "maj9", 2],
    [0, "maj9", 2],
  ], // I–bVII–IV–I (mixolydian)
  [
    [2, "m9", 4],
    [7, "13", 4],
  ], // ii–V vamp
  [
    [0, "maj9", 2],
    [2, "9", 2],
    [5, "maj9", 2],
    [5, "m9", 2],
  ], // I–II7–IV–iv (lydian lift, borrowed iv)
  [
    [9, "m9", 2],
    [2, "m9", 2],
    [7, "13", 2],
    [0, "maj9", 2],
  ], // vi–ii–V–I
  [
    [0, "maj7", 1],
    [4, "m7", 1],
    [5, "maj7", 1],
    [7, "9", 1],
    [9, "m7", 2],
    [2, "m9", 1],
    [7, "13", 1],
  ], // walking-up line
  [
    [3, "maj9", 2],
    [2, "m9", 2],
    [0, "maj9", 4],
  ], // bIII–ii–I (back-door feel)
  [
    [0, "6/9", 2],
    [4, "7b9", 2],
    [9, "m9", 2],
    [7, "13", 2],
  ], // I–III7–vi–V (secondary dominant)
];

const DARK_TEMPLATES: readonly (readonly Step[])[] = [
  [
    [0, "m9", 2],
    [5, "m7", 2],
    [10, "9", 2],
    [3, "maj9", 2],
  ], // i–iv–bVII–bIII
  [
    [2, "m7b5", 2],
    [7, "7b9", 2],
    [0, "m9", 4],
  ], // iiø–V7b9–i
  [
    [0, "m7", 2],
    [8, "maj9", 2],
    [2, "m7b5", 2],
    [7, "7b9", 2],
  ], // i–bVI–iiø–V
  [
    [0, "m11", 2],
    [10, "13", 2],
    [8, "maj7", 2],
    [7, "7b9", 2],
  ],
  [
    [0, "m9", 2],
    [8, "maj7", 2],
    [3, "maj9", 2],
    [10, "9", 2],
  ],
  [
    [0, "m9", 4],
    [5, "9", 4],
  ], // dorian vamp (i–IV7)
  [
    [0, "m11", 2],
    [3, "maj9", 2],
    [5, "m9", 2],
    [7, "m7", 2],
  ], // i–bIII–iv–v (aeolian)
  [
    [0, "m9", 2],
    [10, "maj9", 2],
    [8, "maj9", 2],
    [10, "9", 2],
  ], // i–bVII–bVI–bVII
  [
    [5, "m9", 2],
    [10, "13", 2],
    [3, "maj9", 2],
    [8, "maj9", 2],
  ], // iv–bVII–bIII–bVI
  [
    [0, "m7", 2],
    [1, "maj7", 2],
    [0, "m7", 2],
    [10, "9", 2],
  ], // phrygian shimmer
];

const SLEEPY_TEMPLATES: readonly (readonly Step[])[] = [
  [
    [0, "maj9", 4],
    [5, "maj7", 4],
  ],
  [
    [0, "6/9", 2],
    [9, "m9", 2],
    [5, "maj9", 2],
    [0, "maj9", 2],
  ],
  [
    [9, "m9", 4],
    [5, "maj9", 4],
  ],
];

const SLEEPY_DARK: readonly (readonly Step[])[] = [
  [
    [0, "m9", 4],
    [8, "maj7", 4],
  ],
  [
    [0, "m11", 4],
    [3, "maj9", 4],
  ],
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
  const pool = mood === "sleepy" || mood === "ambient" ? (style.dark ? SLEEPY_DARK : SLEEPY_TEMPLATES) : style.dark ? DARK_TEMPLATES : MAJOR_TEMPLATES;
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

/** Lo-fi groove families; each song picks one so songs don't all sit on the same beat. */
export type DrumPattern = "boombap" | "laidback" | "halftime" | "shuffle" | "sparse" | "broken";

function lofiPattern(p: DrumPattern, rng: Rng, d: DrumBar) {
  const hats = (every: number, vel: number) => {
    for (let s = 0; s < 16; s += every) d.hat[s] = s % 4 === 0 ? vel : vel * 0.65;
  };
  switch (p) {
    case "laidback": // kick behind the beat, open hats
      d.kick[0] = 1;
      d.kick[9] = 0.7;
      if (rng() < 0.5) d.kick[11] = 0.5;
      d.snare[4] = 0.75;
      d.snare[12] = 0.8;
      hats(4, 0.5);
      d.hat[6] = d.hat[14] = 0.3;
      return;
    case "halftime": // one snare per bar, roomy
      d.kick[0] = 1;
      if (rng() < 0.6) d.kick[10] = 0.7;
      d.snare[8] = 0.85;
      hats(2, 0.45);
      return;
    case "shuffle": // triplet-ish swing feel on the hats
      d.kick[0] = 1;
      d.kick[10] = 0.7;
      d.snare[4] = 0.8;
      d.snare[12] = 0.8;
      for (const s of [0, 3, 4, 7, 8, 11, 12, 15]) d.hat[s] = s % 4 === 0 ? 0.5 : 0.3;
      if (rng() < 0.3) d.snare[15] = 0.25;
      return;
    case "sparse": // kick and rim only
      d.kick[0] = 0.9;
      if (rng() < 0.5) d.kick[8] = 0.6;
      d.snare[12] = 0.5;
      hats(8, 0.35);
      return;
    case "broken": // syncopated, kicks off the grid
      d.kick[0] = 1;
      d.kick[3] = 0.6;
      d.kick[10] = 0.8;
      if (rng() < 0.5) d.kick[13] = 0.5;
      d.snare[6] = 0.75;
      d.snare[12] = 0.85;
      hats(2, 0.4);
      d.hat[7] = 0.25;
      return;
    default: // boom bap
      d.kick[0] = 1;
      if (rng() < 0.6) d.kick[7] = 0.6;
      if (rng() < 0.5) d.kick[10] = 0.8;
      if (rng() < 0.2) d.kick[14] = 0.5;
      d.snare[4] = 0.8;
      d.snare[12] = 0.85;
      if (rng() < 0.2) d.snare[15] = 0.3;
      for (let s = 0; s < 16; s += 2) {
        d.hat[s] = s % 4 === 0 ? 0.55 : 0.35;
        if (rng() < 0.12) d.hat[s + 1] = 0.2;
        if (rng() < 0.08) d.hat[s] = 0;
      }
  }
}

/** One note of a song's motif: when (16th step in a 2-bar phrase), which chord tone, how long. */
export interface MotifNote {
  step: number;
  degree: number;
  len: number;
  vel: number;
}

/** What makes a song this song: its lead sound, groove, bass line and a melody it keeps returning to. */
export interface Arrangement {
  keys: Style["instrument"] | "vibes";
  drums: DrumPattern;
  bass: "root" | "octave" | "walking";
  motif: MotifNote[];
}

/** A 2-bar motif: 4–7 notes, mostly stepwise between chord tones, ending on a long note. */
export function generateMotif(rng: Rng): MotifNote[] {
  const count = 4 + Math.floor(rng() * 4);
  const out: MotifNote[] = [];
  let step = Math.floor(rng() * 4) * 2;
  let degree = Math.floor(rng() * 3);
  for (let i = 0; i < count && step < 30; i++) {
    const last = i === count - 1;
    const len = last ? 6 : pick([2, 2, 3, 4], rng);
    out.push({ step, degree, len, vel: 0.4 + rng() * 0.25 });
    step += len + (rng() < 0.3 ? 2 : 0);
    degree = Math.max(0, degree + pick([-1, 1, 1, 2, -2], rng));
  }
  return out;
}

export function arrangeSong(style: Style, mood: Mood, rng: Rng): Arrangement {
  const keys: Record<Mood, Arrangement["keys"][]> = {
    chill: ["rhodes", "rhodes", "piano", "nylon", "vibes"],
    jazzy: ["rhodes", "vibes", "piano"],
    sleepy: ["rhodes", "piano", "vibes"],
    piano: ["piano"],
    ambient: ["pad"],
    bossa: ["nylon"],
    chiptune: ["chip"],
  };
  const drums: Record<Mood, DrumPattern[]> = {
    chill: ["boombap", "laidback", "halftime", "broken", "sparse"],
    jazzy: ["shuffle", "boombap", "laidback"],
    sleepy: ["sparse", "halftime"],
    piano: ["sparse"],
    ambient: ["sparse"],
    bossa: ["boombap"],
    chiptune: ["boombap"],
  };
  const bass: Record<Mood, Arrangement["bass"][]> = {
    chill: ["root", "octave", "root"],
    jazzy: ["walking", "walking", "root"],
    sleepy: ["root"],
    piano: ["root"],
    ambient: ["root"],
    bossa: ["root"],
    chiptune: ["octave"],
  };
  void style;
  return { keys: pick(keys[mood], rng), drums: pick(drums[mood], rng), bass: pick(bass[mood], rng), motif: generateMotif(rng) };
}

/** MIDI note for a motif degree over a chord: walks the chord's tones (plus 9th), near the middle register. */
export function motifMidi(chord: Chord, degree: number, around = 72): number {
  const pcs = [...new Set([...QUALITY_INTERVALS[chord.quality], 14].map((i) => (chord.root + i) % 12))].sort((a, b) => a - b);
  const pc = pcs[degree % pcs.length];
  const octave = Math.floor(degree / pcs.length);
  let m = pc + 12 * Math.round((around - pc) / 12) + 12 * octave;
  while (m > 88) m -= 12;
  while (m < 62) m += 12;
  return m;
}

/** A walking bass note for a beat: root, chord tones, then a half-step into the next chord. */
export function walkingNote(chord: Chord, next: Chord, beat: number, rng: Rng): number {
  const root = bassNote(chord);
  const ivs = QUALITY_INTERVALS[chord.quality];
  if (beat === 0) return root;
  if (beat === 3) return bassNote(next) + (rng() < 0.5 ? -1 : 1);
  return root + pick(ivs.slice(1, 3), rng);
}

export function drumBar(style: Style, rng: Rng, pattern: DrumPattern = "boombap"): DrumBar {
  const z = () => new Array<number>(16).fill(0);
  const d: DrumBar = { kick: z(), snare: z(), hat: z() };
  if (style.drums === "none") return d;
  if (style.kit === "bossa") {
    // surdo on 1 and 3 with pickups, rim on the clave's three side, shaker on every 16th
    d.kick[0] = 0.8;
    d.kick[6] = 0.5;
    d.kick[8] = 0.8;
    d.kick[14] = 0.5;
    for (const s of [0, 6, 12]) d.snare[s] = 0.45;
    for (let s = 0; s < 16; s++) d.hat[s] = s % 2 === 0 ? 0.3 : 0.18;
    return d;
  }
  if (style.kit === "chip") {
    d.kick[0] = 1;
    d.kick[8] = 1;
    if (rng() < 0.5) d.kick[10] = 0.7;
    d.snare[4] = 0.9;
    d.snare[12] = 0.9;
    if (rng() < 0.3) d.snare[14] = 0.5;
    for (let s = 0; s < 16; s += 2) d.hat[s] = 0.45;
    return d;
  }
  lofiPattern(pattern, rng, d);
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

/** Where in the arrangement an 8-bar cycle sits: intro → A → B → A → break, round and round. */
export type Section = "intro" | "a" | "b" | "break";
const FORM: Section[] = ["intro", "a", "b", "a", "break"];
export function sectionOf(cycle: number): Section {
  return FORM[cycle % FORM.length];
}

/** 16th steps where bossa comping strikes the chord (a partido-alto-ish pattern). */
export const COMP_STEPS = [0, 3, 6, 10, 12];

/** Arpeggio order over a voicing: up, then down, by 8ths (chip runs 16ths). */
export function arpNote(voicing: number[], step: number, sixteenths: boolean): number | null {
  if (!voicing.length) return null;
  if (!sixteenths && step % 2) return null;
  const i = sixteenths ? step : step / 2;
  const up = [...voicing, voicing[0] + 12];
  const cyc = [...up, ...up.slice(1, -1).reverse()];
  return cyc[i % cyc.length];
}

/** Each song is one pass through the form; its name stays for the whole song. */
export const SONG_SECTIONS = 5;

/** the name list per mood: the catalogue holds the words (engine.songs.<mood>.n0..n11) */
const SONG_INDEX = ["n0", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8", "n9", "n10", "n11"] as const;

/** A song's name from its seed (same seed → same name), e.g. 「深夜電台」. */
export function songName(mood: Mood, seed: number): string {
  return tr("music")(`engine.songs.${mood}.${SONG_INDEX[seed % SONG_INDEX.length]}`);
}
