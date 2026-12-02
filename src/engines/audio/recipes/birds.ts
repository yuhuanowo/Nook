import type { AudioGraph } from "../graph";
import { biquad, createBag, createTicker, gain, type Recipe } from "../kit";
import { advancePoisson, birdPhraseRate, clamp01, rand, randInt, type PoissonState } from "../math";

export function birds(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const lp = biquad(ctx, bag, "lowpass", 6000, 0.5);
  const bus = gain(ctx, bag, 0.5);
  lp.connect(bus).connect(output);
  let v = 0;

  function chirp(dest: AudioNode, t: number, f0: number, f1: number, dur: number, amp: number, fmHz = 0, fmDepth = 0) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(amp, t + Math.min(0.012, dur * 0.3));
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.03);
    if (fmHz > 0) {
      const m = ctx.createOscillator();
      m.frequency.value = fmHz;
      const md = ctx.createGain();
      md.gain.value = fmDepth;
      m.connect(md).connect(o.frequency);
      m.start(t);
      m.stop(t + dur + 0.03);
    }
  }

  function phrase(t: number) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.8, 0.8);
    pan.connect(lp);
    const base = rand(2400, 4200);
    const amp = rand(0.05, 0.12);
    const kind = randInt(0, 2);
    if (kind === 0) {
      const n = randInt(3, 6);
      const gap = rand(0.11, 0.2);
      for (let i = 0; i < n; i++) chirp(pan, t + i * gap, base, base * rand(1.2, 1.5), rand(0.06, 0.1), amp, rand(40, 80), 150);
    } else if (kind === 1) {
      const n = randInt(2, 3);
      let f = base * 0.8;
      for (let i = 0; i < n; i++) {
        chirp(pan, t + i * 0.34, f * 1.1, f, rand(0.22, 0.3), amp * 0.9);
        f *= rand(0.8, 0.95);
      }
    } else {
      const n = randInt(8, 14);
      for (let i = 0; i < n; i++) chirp(pan, t + i * 0.055, base + (i % 2) * 220, base * 1.05 + (i % 2) * 220, 0.035, amp * 0.8);
    }
  }

  const st: PoissonState = { next: 0, rate: 0 };
  createTicker(ctx, (now, to) => advancePoisson(st, now, to, birdPhraseRate(v), phrase), bag);

  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
