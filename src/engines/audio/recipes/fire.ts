import type { AudioGraph } from "../graph";
import { biquad, cachedBuffer, createBag, createTicker, feed, gain, makeBuffer, noiseLfo, pick, playBuffer, smooth, stereoBuses, widen, type Recipe } from "../kit";
import { advancePoisson, clamp01, fireCrackleRate, rand, type PoissonState } from "../math";

const tick = (ctx: AudioContext, k: number) =>
  cachedBuffer(ctx, `fire${k}`, () => {
    const dur = [0.004, 0.009, 0.02][k];
    let prev = 0;
    return makeBuffer(ctx, dur * 6, (t) => {
      const w = Math.random() * 2 - 1;
      const hp = w - prev;
      prev = w;
      return (k === 2 ? w * 0.7 : hp * 0.6) * Math.exp(-t / dur);
    });
  });

export function fire(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  const rlp = biquad(ctx, bag, "lowpass", 650, 0.5);
  const roar = gain(ctx, bag, 0.4);
  feed(g, bag, "brown", rlp);
  rlp.connect(roar);
  widen(ctx, bag, roar, output, 0.8);
  noiseLfo(g, bag, 0.8, 0.12, roar.gain);
  noiseLfo(g, bag, 3, 0.05, roar.gain);

  const hhp = biquad(ctx, bag, "highpass", 1500);
  const hlp = biquad(ctx, bag, "lowpass", 5000, 0.5);
  const hiss = gain(ctx, bag, 0.03);
  feed(g, bag, "pink", hhp);
  hhp.connect(hlp).connect(hiss);
  widen(ctx, bag, hiss, output, 0.6);
  noiseLfo(g, bag, 2, 0.015, hiss.gain);

  const cl = biquad(ctx, bag, "lowpass", 6000, 0.5);
  cl.connect(output);
  const buses = stereoBuses(ctx, bag, cl);

  const st: PoissonState = { next: 0, rate: 0 };
  createTicker(
    ctx,
    (now, to) => {
      advancePoisson(st, now, to, fireCrackleRate(v), (t) => {
        const bus = pick(buses);
        const big = Math.random() < 0.12;
        const n = Math.random() < 0.3 ? 2 + Math.floor(rand(0, 3)) : 1;
        for (let i = 0; i < n; i++) {
          const tt = t + i * rand(0.01, 0.06);
          if (big) playBuffer(ctx, tick(ctx, 2), tt, bus, { gain: rand(0.25, 0.5), rate: rand(0.6, 1) });
          else playBuffer(ctx, tick(ctx, Math.floor(rand(0, 2))), tt, bus, { gain: rand(0.1, 0.35), rate: rand(0.8, 1.8) });
        }
      });
    },
    bag,
  );

  const out: Recipe = {
    output,
    setIntensity(x) {
      v = clamp01(x);
      smooth(roar.gain, 0.3 + 0.5 * v, ctx);
      smooth(rlp.frequency, 450 + 500 * v, ctx);
      smooth(hiss.gain, 0.02 + 0.07 * v, ctx);
    },
    dispose: () => bag.dispose(),
  };
  out.setIntensity(0);
  return out;
}
