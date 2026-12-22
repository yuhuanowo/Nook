import { describe, expect, it } from "vitest";
import {
  PROGRESSION_BARS,
  QUALITY_INTERVALS,
  arpNote,
  sectionOf,
  arrangeSong,
  generateMotif,
  motifMidi,
  walkingNote,
  bassNote,
  drumBar,
  generateFill,
  generateProgression,
  mulberry32,
  resolveStyle,
  swingOffset,
  trackName,
  voiceChord,
} from "./theory";

describe("resolveStyle (rain / night -> mood)", () => {
  it("calm day uses the mood preset", () => {
    const s = resolveStyle({ mood: "chill", rain: 0, night: false });
    expect(s.dark).toBe(false);
    expect(s.label).toBe("Chill");
  });
  it("rain >= 0.5 or night goes dark, slower, wetter", () => {
    const day = resolveStyle({ mood: "chill", rain: 0.49, night: false });
    const rain = resolveStyle({ mood: "chill", rain: 0.5, night: false });
    const night = resolveStyle({ mood: "chill", rain: 0, night: true });
    expect(day.dark).toBe(false);
    for (const s of [rain, night]) {
      expect(s.dark).toBe(true);
      expect(s.bpmMax).toBeLessThan(day.bpmMax);
      expect(s.reverb).toBeGreaterThan(day.reverb);
      expect(s.cutoff).toBeLessThan(day.cutoff);
    }
    expect(rain.label).toBe("Rainy");
    expect(night.label).toBe("Midnight");
  });
  it("bpm always within 70..88", () => {
    for (const mood of ["chill", "jazzy", "sleepy"] as const)
      for (const dark of [false, true]) {
        const s = resolveStyle({ mood, rain: dark ? 1 : 0, night: false });
        expect(s.bpmMin).toBeGreaterThanOrEqual(70);
        expect(s.bpmMax).toBeLessThanOrEqual(88);
      }
  });
});

describe("generateProgression", () => {
  it("always fills exactly 8 bars with valid chords", () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = mulberry32(seed);
      const mood = (["chill", "jazzy", "sleepy"] as const)[seed % 3];
      const style = resolveStyle({ mood, rain: seed % 2 ? 1 : 0, night: false });
      const p = generateProgression(style, mood, rng);
      expect(p.barChord).toHaveLength(PROGRESSION_BARS);
      for (const c of p.chords) {
        expect(c.root).toBeGreaterThanOrEqual(0);
        expect(c.root).toBeLessThan(12);
        expect(QUALITY_INTERVALS[c.quality]).toBeDefined();
      }
      p.barChord.forEach((i) => expect(p.chords[i]).toBeDefined());
    }
  });
  it("is deterministic per seed and dark pool is minor-ish", () => {
    const style = resolveStyle({ mood: "chill", rain: 1, night: false });
    const a = generateProgression(style, "chill", mulberry32(5));
    const b = generateProgression(style, "chill", mulberry32(5));
    expect(a).toEqual(b);
    expect(["m9", "m7", "m7b5", "m11"]).toContain(a.chords[0].quality);
  });
  it("names the track", () => {
    const style = resolveStyle({ mood: "chill", rain: 1, night: false });
    const c = { root: 2, quality: "m9", bars: 2, symbol: "Dm9" } as const;
    expect(trackName(style, c)).toBe("Nook Radio · Rainy Dm9");
  });
});

describe("voicings, fills, drums", () => {
  const chord = { root: 2, quality: "m9", bars: 2, symbol: "Dm9" } as const;
  it("voicing is sorted, in range and rootless", () => {
    const rng = mulberry32(1);
    let prev: number[] | null = null;
    for (let i = 0; i < 50; i++) {
      const v = voiceChord(chord, prev, rng);
      expect(v.length).toBeGreaterThanOrEqual(2);
      expect([...v].sort((a, b) => a - b)).toEqual(v);
      v.forEach((n) => {
        expect(n).toBeGreaterThanOrEqual(52);
        expect(n).toBeLessThanOrEqual(72);
      });
      prev = v;
    }
  });
  it("bass stays in the low octave", () => {
    for (let r = 0; r < 12; r++) {
      const n = bassNote({ ...chord, root: r });
      expect(n).toBeGreaterThanOrEqual(35);
      expect(n).toBeLessThanOrEqual(47);
    }
  });
  it("fills stay inside the bar", () => {
    for (let s = 0; s < 50; s++)
      generateFill(chord, mulberry32(s), true).forEach((n) => {
        expect(n.step).toBeLessThan(16);
        expect(n.midi).toBeGreaterThanOrEqual(66);
      });
  });
  it("drums: soft has no snare, none is silent, swing delays off-beats", () => {
    const soft = drumBar({ ...resolveStyle({ mood: "sleepy", rain: 0, night: false }) }, mulberry32(1));
    expect(soft.snare.every((v) => v === 0)).toBe(true);
    expect(soft.kick[0]).toBeGreaterThan(0);
    const none = drumBar({ ...resolveStyle({ mood: "chill", rain: 0, night: false }), drums: "none" }, mulberry32(1));
    expect(none.kick.concat(none.snare, none.hat).every((v) => v === 0)).toBe(true);
    expect(swingOffset(1, 0.3)).toBe(0.3);
    expect(swingOffset(2, 0.3)).toBe(0);
  });
});

describe("more styles", () => {
  it("each mood picks its own instrument, pattern and kit", () => {
    expect(resolveStyle({ mood: "piano", rain: 0, night: false })).toMatchObject({ instrument: "piano", pattern: "arp", drums: "none" });
    expect(resolveStyle({ mood: "ambient", rain: 0, night: false })).toMatchObject({ instrument: "pad", pattern: "pad", drums: "none" });
    expect(resolveStyle({ mood: "bossa", rain: 0, night: false })).toMatchObject({ instrument: "nylon", pattern: "comp", kit: "bossa" });
    expect(resolveStyle({ mood: "chiptune", rain: 0, night: false })).toMatchObject({ instrument: "chip", kit: "chip" });
  });

  it("bossa and chip drums keep their own grooves", () => {
    const b = drumBar(resolveStyle({ mood: "bossa", rain: 0, night: false }), mulberry32(3));
    expect(b.hat.every((v) => v > 0)).toBe(true); // shaker on every 16th
    expect(b.kick[0]).toBeGreaterThan(0);
    const c = drumBar(resolveStyle({ mood: "chiptune", rain: 0, night: false }), mulberry32(3));
    expect(c.snare[4]).toBeGreaterThan(0);
    expect(c.snare[12]).toBeGreaterThan(0);
  });

  it("the arrangement cycles intro → A → B → A → break", () => {
    expect([0, 1, 2, 3, 4, 5].map(sectionOf)).toEqual(["intro", "a", "b", "a", "break", "intro"]);
  });

  it("arpeggios walk up then down, 8ths unless chip", () => {
    const v = [60, 64, 67];
    expect([0, 2, 4, 6, 8, 10].map((s) => arpNote(v, s, false))).toEqual([60, 64, 67, 72, 67, 64]);
    expect(arpNote(v, 1, false)).toBeNull();
    expect(arpNote(v, 1, true)).toBe(64);
  });
});

describe("songs: arrangement, motif, grooves", () => {
  const style = (mood: Parameters<typeof resolveStyle>[0]["mood"]) => resolveStyle({ mood, rain: 0, night: false });

  it("the same seed arranges the same song; different seeds vary", () => {
    const a = arrangeSong(style("chill"), "chill", mulberry32(42));
    const b = arrangeSong(style("chill"), "chill", mulberry32(42));
    expect(a).toEqual(b);
    const seen = new Set<string>();
    for (let s = 1; s <= 40; s++) {
      const x = arrangeSong(style("chill"), "chill", mulberry32(s));
      seen.add(`${x.keys}/${x.drums}/${x.bass}`);
    }
    // lead × groove × bass gives many combinations
    expect(seen.size).toBeGreaterThan(8);
  });

  it("a motif moves forward in time and ends on a long note inside two bars", () => {
    for (let s = 1; s <= 20; s++) {
      const m = generateMotif(mulberry32(s));
      expect(m.length).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < m.length; i++) expect(m[i].step).toBeGreaterThan(m[i - 1].step);
      expect(m[m.length - 1].len).toBe(6);
      expect(m[m.length - 1].step).toBeLessThan(32);
    }
  });

  it("motif notes are chord tones in a singable register", () => {
    const chord = { root: 2, quality: "m9" as const, bars: 2, symbol: "Dm9" };
    const pcs = new Set([...QUALITY_INTERVALS.m9, 14].map((i) => (2 + i) % 12));
    for (let d = 0; d < 8; d++) {
      const m = motifMidi(chord, d);
      expect(pcs.has(m % 12)).toBe(true);
      expect(m).toBeGreaterThanOrEqual(62);
      expect(m).toBeLessThanOrEqual(88);
    }
  });

  it("walking bass starts on the root and steps into the next chord by a half step", () => {
    const c = { root: 2, quality: "m7" as const, bars: 1, symbol: "Dm7" };
    const n = { root: 7, quality: "7" as const, bars: 1, symbol: "G7" };
    expect(walkingNote(c, n, 0, mulberry32(1))).toBe(bassNote(c));
    expect(Math.abs(walkingNote(c, n, 3, mulberry32(1)) - bassNote(n))).toBe(1);
  });

  it("every lo-fi groove has a downbeat and a backbeat", () => {
    for (const p of ["boombap", "laidback", "halftime", "shuffle", "sparse", "broken"] as const) {
      const d = drumBar(style("chill"), mulberry32(3), p);
      expect(d.kick[0], p).toBeGreaterThan(0);
      expect(
        d.snare.some((v) => v > 0),
        p,
      ).toBe(true);
    }
  });
});
