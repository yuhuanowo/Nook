import type { AudioGraph } from "../graph";
import { biquad, createBag, createTicker, gain, type Recipe } from "../kit";
import { clamp01, cricketCount, rand } from "../math";

export function crickets(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const lp = biquad(ctx, bag, "lowpass", 6000, 0.5);
  lp.connect(output);
  let v = 0;

  const voices = [4480, 4620, 4350, 4760].map((f, i) => {
    const o = bag.track(ctx.createOscillator());
    o.frequency.value = f + rand(-30, 30);
    const e = gain(ctx, bag, 0);
    const pan = bag.track(ctx.createStereoPanner());
    pan.pan.value = [-0.6, 0.5, -0.2, 0.8][i];
    o.connect(e).connect(pan).connect(lp);
    o.start();
    return { env: e.gain, next: 0, restUntil: 0, left: 0, amp: rand(0.025, 0.04) };
  });

  createTicker(
    ctx,
    (now, to) => {
      const active = cricketCount(v);
      voices.forEach((c, i) => {
        if (i >= active) {
          c.next = 0;
          return;
        }
        if (c.next < now - 0.3) c.next = now + rand(0, 1);
        while (c.next < to) {
          if (c.left <= 0) {
            c.left = Math.floor(rand(4, 10));
            c.next += rand(1, 3.5);
            continue;
          }
          const t = c.next;
          const pulses = Math.random() < 0.6 ? 3 : 4;
          for (let p = 0; p < pulses; p++) {
            const tp = t + p * 0.042;
            c.env.setValueAtTime(0, tp);
            c.env.linearRampToValueAtTime(c.amp, tp + 0.006);
            c.env.linearRampToValueAtTime(0, tp + 0.026);
          }
          c.left--;
          c.next += rand(0.42, 0.62);
        }
      });
    },
    bag,
  );

  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
