import type { AudioGraph } from "../graph";
import { biquad, cachedBuffer, createBag, createTicker, feed, gain, makeBuffer, pick, playBuffer, ping, smooth, stereoBuses, widen, type Recipe } from "../kit";
import { advancePoisson, clamp01, lerp, rainBedCutoff, rainDropRate, rand, type PoissonState } from "../math";

const dropBuf = (ctx: AudioContext, k: number) =>
  cachedBuffer(ctx, `drop${k}`, () => {
    let lp = 0;
    const a = [0.55, 0.35, 0.2][k];
    const dur = [0.012, 0.02, 0.03][k];
    return makeBuffer(ctx, dur * 5, (t) => {
      lp += a * (Math.random() * 2 - 1 - lp);
      return lp * Math.exp(-t / dur) * 1.6;
    });
  });

export function rain(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  // bed: dense filtered pink
  const hp = biquad(ctx, bag, "highpass", 380);
  const lp = biquad(ctx, bag, "lowpass", 3000, 0.5);
  const bed = gain(ctx, bag, 0);
  feed(g, bag, "pink", hp);
  hp.connect(lp).connect(bed);
  widen(ctx, bag, bed, output);
  // low rumble for downpours
  const blp = biquad(ctx, bag, "lowpass", 420);
  const body = gain(ctx, bag, 0);
  feed(g, bag, "brown", blp);
  blp.connect(body);
  widen(ctx, bag, body, output, 0.6);
  // droplets
  const dlp = biquad(ctx, bag, "lowpass", 7500);
  const drops = gain(ctx, bag, 0.9);
  dlp.connect(drops).connect(output);
  const buses = stereoBuses(ctx, bag, dlp);

  const st: PoissonState = { next: 0, rate: 0 };
  createTicker(
    ctx,
    (now, to) => {
      advancePoisson(st, now, to, rainDropRate(v), (t) => {
        const bus = pick(buses);
        const amp = rand(0.15, 0.5) * lerp(0.5, 1, v);
        if (Math.random() < 0.28) ping(ctx, t, rand(1800, 4200), rand(0.012, 0.03), amp * 0.12, bus, 0.001);
        else playBuffer(ctx, dropBuf(ctx, Math.floor(Math.random() * 3)), t, bus, { gain: amp, rate: rand(0.8, 1.3) });
      });
    },
    bag,
  );

  const out: Recipe = {
    output,
    setIntensity(x) {
      v = clamp01(x);
      smooth(bed.gain, 0.1 + 0.55 * v, ctx);
      smooth(lp.frequency, rainBedCutoff(v), ctx);
      smooth(body.gain, 0.5 * v * v, ctx);
      smooth(drops.gain, 0.5 + 0.5 * v, ctx);
    },
    dispose: () => bag.dispose(),
  };
  out.setIntensity(0);
  return out;
}
