import type { AudioGraph } from "../graph";
import { biquad, cachedBuffer, createBag, createTicker, gain, makeBuffer, pick, playBuffer, stereoBuses, type Recipe } from "../kit";
import { clamp01, lerp, rand, randInt } from "../math";

const keyBuf = (ctx: AudioContext, k: number) =>
  cachedBuffer(ctx, `key${k}`, () => {
    const space = k === 3;
    const f = space ? 110 : 170 + k * 40;
    let prev = 0;
    return makeBuffer(ctx, 0.07, (t) => {
      const w = Math.random() * 2 - 1;
      const click = (w - prev) * Math.exp(-t / 0.0022) * 0.5;
      prev = w;
      const clack = w * Math.exp(-t / (space ? 0.012 : 0.006)) * 0.25;
      const thump = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (space ? 0.03 : 0.016)) * (space ? 0.9 : 0.6);
      return click + clack + thump;
    });
  });

export function keyboard(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const lp = biquad(ctx, bag, "lowpass", 7000, 0.5);
  const bus = gain(ctx, bag, 0.8);
  lp.connect(bus).connect(output);
  const buses = stereoBuses(ctx, bag, lp);
  let v = 0;
  let next = 0;
  let left = 0;

  createTicker(
    ctx,
    (now, to) => {
      if (next < now - 0.5) next = now + rand(0.2, 1);
      while (next < to) {
        if (left <= 0) {
          left = randInt(8, 25);
          next += rand(1.5, 6) / (0.4 + v);
          continue;
        }
        const k = Math.random() < 0.1 ? 3 : randInt(0, 2);
        playBuffer(ctx, keyBuf(ctx, k), next, pick(buses), { gain: rand(0.25, 0.55), rate: rand(0.9, 1.15) });
        left--;
        next += (Math.random() < 0.08 ? rand(0.3, 0.6) : rand(0.07, 0.22)) / lerp(0.8, 1.5, v);
      }
    },
    bag,
  );

  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
