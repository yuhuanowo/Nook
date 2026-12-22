import type { AudioGraph } from "../graph";
import { cachedBuffer, createBag, createTicker, gain, makeBuffer, playBuffer, type Recipe } from "../kit";
import { clamp01 } from "../math";

// a wall clock's escapement: a woody click with a short body; tick and tock a little apart in pitch
const click = (ctx: AudioContext, tock: boolean) =>
  cachedBuffer(ctx, tock ? "tock" : "tick", () => {
    const f = tock ? 1650 : 2050;
    let prev = 0;
    return makeBuffer(ctx, 0.06, (t) => {
      const w = Math.random() * 2 - 1;
      const edge = (w - prev) * Math.exp(-t / 0.0012) * 0.6;
      prev = w;
      const body = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.008) * 0.35 + Math.sin(2 * Math.PI * f * 2.7 * t) * Math.exp(-t / 0.004) * 0.15;
      return edge + body;
    });
  });

/** 時鐘滴答: exactly once a second, tick then tock; louder sets it a little brighter (a nearer clock). */
export function clock(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const bus = gain(ctx, bag, 0.55);
  bus.connect(output);
  let v = 0;
  let next = 0;
  let tock = false;
  createTicker(
    ctx,
    (now, to) => {
      if (next < now - 0.5) next = Math.ceil(now);
      while (next < to) {
        playBuffer(ctx, click(ctx, tock), next, bus, { gain: 0.5 + 0.5 * v, rate: 0.96 + 0.06 * v });
        tock = !tock;
        next += 1;
      }
    },
    bag,
  );
  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
