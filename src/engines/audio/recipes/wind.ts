import type { AudioGraph } from "../graph";
import { biquad, createBag, createTicker, feed, gain, smooth, widen, type Recipe } from "../kit";
import { clamp01, lerp, rand } from "../math";

export function wind(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  const gust = gain(ctx, bag, 0.2);
  const b1 = biquad(ctx, bag, "bandpass", 350, 2);
  const b2 = biquad(ctx, bag, "bandpass", 800, 3);
  const g1 = gain(ctx, bag, 1.2);
  const g2 = gain(ctx, bag, 0.6);
  feed(g, bag, "pink", b1);
  feed(g, bag, "pink", b2);
  b1.connect(g1).connect(gust);
  b2.connect(g2).connect(gust);
  const lp = biquad(ctx, bag, "lowpass", 3500, 0.5);
  gust.connect(lp);
  widen(ctx, bag, lp, output, 0.8);

  let next = 0;
  createTicker(
    ctx,
    (now, to) => {
      if (next < now - 0.5) next = now;
      while (next < to) {
        const t = next;
        b1.frequency.setTargetAtTime(rand(220, 420 + 600 * v), t, 1.5);
        b2.frequency.setTargetAtTime(rand(500, 900 + 1100 * v), t, 1.5);
        b1.Q.setTargetAtTime(rand(1.5, 3 + 4 * v), t, 1.2);
        b2.Q.setTargetAtTime(rand(2, 4 + 5 * v), t, 1.2);
        gust.gain.setTargetAtTime(rand(0.25, 1) * (0.3 + 0.7 * v), t, 1.8);
        next += rand(2, 5);
      }
    },
    bag,
  );

  return {
    output,
    setIntensity(x) {
      v = clamp01(x);
      smooth(lp.frequency, lerp(1800, 4200, v), ctx);
    },
    dispose: () => bag.dispose(),
  };
}
