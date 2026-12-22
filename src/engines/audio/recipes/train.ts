import type { AudioGraph } from "../graph";
import { biquad, cachedBuffer, createBag, createTicker, feed, gain, makeBuffer, noiseLfo, playBuffer, widen, type Recipe } from "../kit";
import { clamp01, lerp, rand } from "../math";

// a wheel over a rail joint: a dull metallic knock
const knock = (ctx: AudioContext) =>
  cachedBuffer(ctx, "railKnock", () =>
    makeBuffer(ctx, 0.18, (t) => {
      const w = Math.random() * 2 - 1;
      return (Math.sin(2 * Math.PI * 95 * t) * 0.8 + Math.sin(2 * Math.PI * 240 * t) * 0.3 + w * 0.25) * Math.exp(-t / 0.035);
    }),
  );

/** 火車: inside a carriage — the low rumble, the da-dum of each bogie over a rail joint; louder is faster. */
export function train(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  const lp = biquad(ctx, bag, "lowpass", 180, 0.5);
  const rumble = gain(ctx, bag, 0.6);
  feed(g, bag, "brown", lp);
  lp.connect(rumble);
  widen(ctx, bag, rumble, output, 0.6);
  noiseLfo(g, bag, 0.3, 0.12, rumble.gain);

  const knocks = biquad(ctx, bag, "lowpass", 1400, 0.5);
  const kb = gain(ctx, bag, 0.5);
  knocks.connect(kb).connect(output);

  let next = 0;
  createTicker(
    ctx,
    (now, to) => {
      if (next < now - 0.5) next = now + 0.3;
      while (next < to) {
        // two wheels of a bogie, then the next carriage's
        const gap = lerp(0.16, 0.09, v);
        playBuffer(ctx, knock(ctx), next, knocks, { gain: rand(0.6, 0.9), rate: rand(0.95, 1.05) });
        playBuffer(ctx, knock(ctx), next + gap, knocks, { gain: rand(0.5, 0.8), rate: rand(0.95, 1.05) });
        next += lerp(1.6, 0.75, v) * rand(0.97, 1.03);
      }
    },
    bag,
  );
  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
