import type { AudioGraph } from "../graph";
import { biquad, createBag, feed, gain, noiseLfo, smooth, widen, type Recipe } from "../kit";
import { clamp01, lerp } from "../math";

/** 電風扇／冷氣: a steady low air rush, slowly breathing, with the motor's faint 60 Hz hum; louder runs it faster. */
export function fan(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());

  const lp = biquad(ctx, bag, "lowpass", 500, 0.4);
  const air = gain(ctx, bag, 0.55);
  feed(g, bag, "brown", lp);
  lp.connect(air);
  widen(ctx, bag, air, output, 0.7);
  noiseLfo(g, bag, 0.15, 0.06, air.gain);

  const bp = biquad(ctx, bag, "bandpass", 1200, 0.5);
  const rush = gain(ctx, bag, 0.05);
  feed(g, bag, "pink", bp);
  bp.connect(rush);
  widen(ctx, bag, rush, output, 0.5);

  // the motor: the mains (60 Hz here) and its second harmonic, very quiet
  const hum = gain(ctx, bag, 0.012);
  for (const [f, a] of [
    [60, 1],
    [120, 0.5],
  ] as const) {
    const o = bag.track(ctx.createOscillator());
    o.frequency.value = f;
    const og = gain(ctx, bag, a);
    o.connect(og).connect(hum);
    o.start();
  }
  hum.connect(output);

  return {
    output,
    setIntensity: (x) => {
      const v = clamp01(x);
      smooth(lp.frequency, lerp(320, 900, v), ctx, 1.2);
      smooth(bp.frequency, lerp(900, 1800, v), ctx, 1.2);
    },
    dispose: () => bag.dispose(),
  };
}
