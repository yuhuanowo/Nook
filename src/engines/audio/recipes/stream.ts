import type { AudioGraph } from "../graph";
import { biquad, createBag, createTicker, feed, gain, noiseLfo, pick, ping, smooth, stereoBuses, widen, type Recipe } from "../kit";
import { advancePoisson, clamp01, lerp, rand, type PoissonState } from "../math";

export function stream(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  const hp = biquad(ctx, bag, "highpass", 300);
  const bp = biquad(ctx, bag, "bandpass", 1100, 0.9);
  const body = gain(ctx, bag, 0.5);
  feed(g, bag, "pink", hp);
  hp.connect(bp).connect(body);
  widen(ctx, bag, body, output, 0.7);
  // fast random modulation gives the babbling texture
  noiseLfo(g, bag, 14, 0.28, body.gain);
  noiseLfo(g, bag, 40, 0.1, body.gain);
  noiseLfo(g, bag, 9, 350, bp.frequency);

  const bubbles = biquad(ctx, bag, "lowpass", 4500, 0.5);
  const bg = gain(ctx, bag, 0.8);
  bubbles.connect(bg).connect(output);
  const buses = stereoBuses(ctx, bag, bubbles);
  const st: PoissonState = { next: 0, rate: 0 };
  createTicker(
    ctx,
    (now, to) => {
      advancePoisson(st, now, to, 8 + 45 * v, (t) => {
        const f = rand(500, 1800);
        const o = ctx.createOscillator();
        const e = ctx.createGain();
        const d = rand(0.025, 0.06);
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * rand(1.5, 2.2), t + d);
        e.gain.setValueAtTime(0.0001, t);
        e.gain.linearRampToValueAtTime(rand(0.02, 0.07), t + 0.006);
        e.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(e).connect(pick(buses));
        o.start(t);
        o.stop(t + d + 0.02);
        if (Math.random() < 0.1) ping(ctx, t, rand(2000, 3200), 0.04, 0.015, pick(buses));
      });
    },
    bag,
  );

  return {
    output,
    setIntensity(x) {
      v = clamp01(x);
      smooth(body.gain, lerp(0.3, 0.6, v), ctx);
      smooth(bp.frequency, lerp(900, 1500, v), ctx);
    },
    dispose: () => bag.dispose(),
  };
}
