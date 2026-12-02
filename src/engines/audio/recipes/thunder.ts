import type { AudioGraph } from "../graph";
import { biquad, createBag, gain, playBuffer, whiteNoiseBuffer, widen, type Recipe } from "../kit";
import { clamp01, rand } from "../math";

/** Thunder has no autonomous behaviour: the engine calls `trigger` (slider timer, storm coupling, or event). */
export function thunder(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const bus = gain(ctx, bag, 1);
  widen(ctx, bag, bus, output, 0.8);

  return {
    output,
    setIntensity() {},
    trigger(strength) {
      if (ctx.state !== "running") return;
      const s = clamp01(strength);
      const t = ctx.currentTime + 0.03;
      // distant crack, only for close strikes
      if (s > 0.55) {
        const lp = biquad(ctx, bag, "lowpass", 1400, 0.5);
        const hp = biquad(ctx, bag, "highpass", 120);
        lp.connect(hp).connect(bus);
        playBuffer(ctx, whiteNoiseBuffer(ctx), t, lp, { gain: 0.35 * s, offset: rand(0, 3) });
        bag.later(1500, () => {
          lp.disconnect();
          hp.disconnect();
        });
      }
      // rumble: brown noise, lowpass sweeping down, several sub-peaks
      const lp = biquad(ctx, bag, "lowpass", rand(220, 320), 0.7);
      const env = gain(ctx, bag, 0);
      g.noise.brown.connect(lp).connect(env).connect(bus);
      const total = rand(4.5, 8) * (0.6 + 0.6 * s);
      lp.frequency.setValueAtTime(lp.frequency.value, t);
      lp.frequency.exponentialRampToValueAtTime(70, t + total);
      env.gain.setValueAtTime(0, t);
      let tk = t + rand(0.05, 0.3);
      let peak = 1.1 * s;
      env.gain.linearRampToValueAtTime(peak, tk + rand(0.15, 0.4));
      const n = 2 + Math.floor(rand(0, 4));
      for (let i = 0; i < n && tk < t + total * 0.7; i++) {
        tk += rand(0.5, 1.3);
        peak *= rand(0.45, 0.9);
        env.gain.linearRampToValueAtTime(peak * 0.4, tk - 0.1);
        env.gain.linearRampToValueAtTime(peak, tk + rand(0.1, 0.3));
      }
      env.gain.linearRampToValueAtTime(0, t + total);
      bag.later((total + 1) * 1000, () => {
        g.noise.brown.disconnect(lp);
        env.disconnect();
        lp.disconnect();
      });
    },
    dispose: () => bag.dispose(),
  };
}
