import type { AudioGraph } from "../graph";
import { biquad, createBag, createTicker, feed, gain, widen, type Recipe } from "../kit";
import { clamp01, lerp, rand, wavePeriod } from "../math";

export function waves(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  const lp = biquad(ctx, bag, "lowpass", 180, 0.6);
  const surge = gain(ctx, bag, 0.15);
  feed(g, bag, "brown", lp);
  lp.connect(surge);
  widen(ctx, bag, surge, output, 0.8);

  const fhp = biquad(ctx, bag, "highpass", 1400);
  const flp = biquad(ctx, bag, "lowpass", 5200, 0.5);
  const foam = gain(ctx, bag, 0);
  feed(g, bag, "pink", fhp);
  fhp.connect(flp).connect(foam);
  widen(ctx, bag, foam, output, 0.6);

  // Asymmetric swell: fast-ish rise, long drain. Automation is chained wave to wave.
  let next = 0;
  const LO = 170;
  createTicker(
    ctx,
    (now, to) => {
      if (next < now - 0.5) {
        next = now;
        lp.frequency.setValueAtTime(LO, now);
        surge.gain.setValueAtTime(0.12, now);
        foam.gain.setValueAtTime(0, now);
      }
      while (next < to) {
        const period = wavePeriod(v) * rand(0.85, 1.2);
        const rise = period * rand(0.3, 0.4);
        const crest = lerp(450, 1300, v) * rand(0.85, 1.15);
        const peak = (0.2 + 0.5 * v) * rand(0.8, 1.1);
        const t1 = next + rise;
        const t2 = next + period;
        lp.frequency.exponentialRampToValueAtTime(crest, t1);
        lp.frequency.exponentialRampToValueAtTime(LO, t2);
        surge.gain.linearRampToValueAtTime(peak, t1);
        surge.gain.linearRampToValueAtTime(0.12, t2);
        // foam hiss peaks just after the crest and fizzles out
        const fpk = (0.04 + 0.16 * v) * rand(0.8, 1.1);
        foam.gain.linearRampToValueAtTime(fpk * 0.3, t1 - rise * 0.2);
        foam.gain.linearRampToValueAtTime(fpk, t1 + period * 0.1);
        foam.gain.linearRampToValueAtTime(0, t2);
        next = t2;
      }
    },
    bag,
  );

  return {
    output,
    setIntensity: (x) => void (v = clamp01(x)),
    dispose: () => bag.dispose(),
  };
}
