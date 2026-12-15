import { describe, expect, it } from "vitest";
import { advancePoisson, cricketCount, effectiveRain, poissonInterval, rainDropRate, thunderCoupled, thunderDelay, volumeCurve, wavePeriod, type PoissonState } from "./math";
import { HUB_RMS, NOISE_GAIN, createNoiseState, makeLoopable, noiseFrame } from "./noise-algos";
import { NOISE_WORKLET_SOURCE } from "./noise-worklet-source";

describe("volumeCurve", () => {
  it("is v^1.6 and clamped", () => {
    expect(volumeCurve(0)).toBe(0);
    expect(volumeCurve(1)).toBe(1);
    expect(volumeCurve(0.5)).toBeCloseTo(Math.pow(0.5, 1.6), 8);
    expect(volumeCurve(2)).toBe(1);
    expect(volumeCurve(-1)).toBe(0);
    expect(volumeCurve(NaN)).toBe(0);
  });
  it("is monotonic", () => {
    let prev = -1;
    for (let v = 0; v <= 1; v += 0.05) {
      const c = volumeCurve(v);
      expect(c).toBeGreaterThanOrEqual(prev);
      prev = c;
    }
  });
});

describe("poisson scheduling", () => {
  it("interval is -ln(1-u)/rate", () => {
    expect(poissonInterval(2, 0)).toBeCloseTo(0, 9);
    expect(poissonInterval(2, 1 - Math.exp(-1))).toBeCloseTo(0.5, 6);
    expect(poissonInterval(0, 0.5)).toBe(Infinity);
  });
  it("mean event count over a long window matches rate", () => {
    const st: PoissonState = { next: 0, rate: 0 };
    let n = 0;
    const rate = 20;
    for (let t = 0; t < 200; t += 1) advancePoisson(st, t, t + 1.2, rate, () => n++);
    // lookahead windows overlap; events are only fired once because `next` advances
    expect(n / 200).toBeGreaterThan(rate * 0.85);
    expect(n / 200).toBeLessThan(rate * 1.15);
  });
  it("does not fire events in the past and resets when rate is zero", () => {
    const st: PoissonState = { next: 0, rate: 0 };
    const fired: number[] = [];
    advancePoisson(st, 10, 11, 50, (t) => fired.push(t));
    expect(fired.every((t) => t >= 10 && t < 11)).toBe(true);
    advancePoisson(st, 11, 12, 0, (t) => fired.push(t));
    expect(st.next).toBe(0);
  });
  it("redraws when rate jumps up", () => {
    const st: PoissonState = { next: 1000, rate: 0.01 };
    let n = 0;
    advancePoisson(
      st,
      0,
      1,
      100,
      () => n++,
      () => 0.5,
    );
    expect(n).toBeGreaterThan(0);
  });
});

describe("intensity mapping", () => {
  it("rain rate grows from drizzle to downpour", () => {
    expect(rainDropRate(0)).toBeLessThan(5);
    expect(rainDropRate(1)).toBeGreaterThan(100);
    expect(rainDropRate(0.5)).toBeGreaterThan(rainDropRate(0.2));
  });
  it("wave period shrinks with intensity", () => {
    expect(wavePeriod(1)).toBeLessThan(wavePeriod(0));
  });
  it("cricket count 0..4", () => {
    expect(cricketCount(0)).toBe(0);
    expect(cricketCount(0.01)).toBe(1);
    expect(cricketCount(1)).toBe(4);
  });
  it("effectiveRain blends weather without lowering the slider", () => {
    expect(effectiveRain(0.3, { kind: "rain", intensity: 0.6 }, true)).toBe(0.6);
    expect(effectiveRain(0.9, { kind: "rain", intensity: 0.6 }, true)).toBe(0.9);
    expect(effectiveRain(0.3, { kind: "rain", intensity: 0.6 }, false)).toBe(0.3);
    expect(effectiveRain(0.3, { kind: "snow", intensity: 1 }, true)).toBe(0.3);
    expect(effectiveRain(0, { kind: "storm", intensity: 0 }, true)).toBeGreaterThanOrEqual(0.8);
    expect(effectiveRain(0, null, true)).toBe(0);
  });
  it("thunder coupling", () => {
    expect(thunderCoupled(0.71, "rain")).toBe(true);
    expect(thunderCoupled(0.2, "storm")).toBe(true);
    expect(thunderCoupled(0.5, "rain")).toBe(false);
    expect(thunderDelay(0)).toBe(25);
    expect(thunderDelay(1)).toBe(90);
  });
});

describe("noise", () => {
  const run = (frames: number, gen: (w: number, out: [number, number, number]) => void) => {
    const sum = [0, 0, 0];
    const peak = [0, 0, 0];
    const out: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < frames; i++) {
      gen(Math.random() * 2 - 1, out);
      for (let c = 0; c < 3; c++) {
        sum[c] += out[c] * out[c];
        peak[c] = Math.max(peak[c], Math.abs(out[c]));
      }
    }
    return { rms: sum.map((s) => Math.sqrt(s / frames)), peak };
  };
  it("all colours are calibrated near HUB_RMS and never clip", () => {
    const s = createNoiseState();
    const { rms, peak } = run(400_000, (w, o) => noiseFrame(s, w, o));
    for (const r of rms) {
      expect(r).toBeGreaterThan(HUB_RMS * 0.6);
      expect(r).toBeLessThan(HUB_RMS * 1.4);
    }
    for (const p of peak) expect(p).toBeLessThan(1.6);
    expect(NOISE_GAIN.white).toBeGreaterThan(0);
  });
  it("worklet source matches noiseFrame", () => {
    let Processor: new () => { process(i: unknown, o: Float32Array[][]): boolean };
    const g = globalThis as Record<string, unknown>;
    g.AudioWorkletProcessor = class {};
    g.registerProcessor = (_n: string, c: typeof Processor) => (Processor = c);
    new Function(NOISE_WORKLET_SOURCE)();
    const p = new Processor!();
    // pin Math.random so both implementations see the same white samples
    const real = Math.random;
    const seq = Array.from({ length: 128 }, (_, i) => ((i * 7919) % 1000) / 1000);
    let k = 0;
    Math.random = () => seq[k++ % seq.length];
    const outs = [[new Float32Array(128)], [new Float32Array(128)], [new Float32Array(128)]];
    p.process([], outs);
    k = 0;
    const s = createNoiseState();
    const f: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < 128; i++) {
      noiseFrame(s, seq[k++ % seq.length] * 2 - 1, f);
      for (let c = 0; c < 3; c++) expect(outs[c][0][i]).toBeCloseTo(f[c], 4);
    }
    Math.random = real;
  });
  it("makeLoopable shortens by the crossfade and joins smoothly", () => {
    const d = new Float32Array(1100).fill(1);
    const o = makeLoopable(d, 100);
    expect(o.length).toBe(1000);
    for (let i = 0; i < 100; i++) expect(o[i]).toBeGreaterThan(0.99);
  });
});
