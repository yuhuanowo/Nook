import type { AudioGraph } from "../graph";
import { biquad, createBag, createTicker, feed, gain, noiseLfo, ping, rand, widen, type Recipe } from "../kit";
import { advancePoisson, clamp01, clinkRate, lerp, type PoissonState } from "../math";

export function cafe(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const murmur = gain(ctx, bag, 0.5);
  const hp = biquad(ctx, bag, "highpass", 300);
  const lp = biquad(ctx, bag, "lowpass", 3000, 0.5);
  hp.connect(lp).connect(murmur);
  widen(ctx, bag, murmur, output, 0.8);

  // a few formant-ish bands, each swelling and fading independently like distant voices
  const bands = [
    [500, 1.2, 1.1],
    [1100, 1.4, 0.8],
    [1900, 1.6, 0.5],
  ] as const;
  bands.forEach(([f, q, lvl], i) => {
    const bp = biquad(ctx, bag, "bandpass", f, q);
    const bg = gain(ctx, bag, 0.55 * lvl);
    feed(g, bag, "pink", bp);
    bp.connect(bg).connect(hp);
    noiseLfo(g, bag, 0.9 + i * 0.7, 0.35 * lvl, bg.gain);
    noiseLfo(g, bag, 2.5 + i, 120 * (i + 1), bp.frequency);
  });

  const clinkBus = gain(ctx, bag, 1);
  const clp = biquad(ctx, bag, "lowpass", 6500, 0.5);
  clinkBus.connect(clp).connect(output);
  let v = 0;
  const st: PoissonState = { next: 0, rate: 0 };
  createTicker(
    ctx,
    (now, to) => {
      advancePoisson(st, now, to, clinkRate(v), (t) => {
        const f = rand(2600, 4300);
        const a = rand(0.02, 0.05) * lerp(0.6, 1, v);
        ping(ctx, t, f, rand(0.15, 0.4), a, clinkBus);
        ping(ctx, t, f * 2.32, rand(0.08, 0.2), a * 0.5, clinkBus);
        ping(ctx, t, f * 3.67, rand(0.04, 0.1), a * 0.25, clinkBus);
        if (Math.random() < 0.25) ping(ctx, t + 0.12, f * 0.97, rand(0.1, 0.25), a * 0.6, clinkBus);
      });
    },
    bag,
  );

  return {
    output,
    setIntensity(x) {
      v = clamp01(x);
      murmur.gain.setTargetAtTime(lerp(0.35, 0.7, v), ctx.currentTime, 0.3);
    },
    dispose: () => bag.dispose(),
  };
}
