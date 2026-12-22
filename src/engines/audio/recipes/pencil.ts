import type { AudioGraph } from "../graph";
import { biquad, createBag, createTicker, gain, whiteNoiseBuffer, type Recipe } from "../kit";
import { clamp01, lerp, rand, randInt } from "../math";

/** 鉛筆書寫: phrases of short graphite strokes (band-passed noise, a fast grainy wobble), pauses between, the odd dot. */
export function pencil(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const hp = biquad(ctx, bag, "highpass", 1800, 0.6);
  const bus = gain(ctx, bag, 1.4);
  hp.connect(bus).connect(output);
  let v = 0;
  let next = 0;
  // it starts writing at once: beginning with a pause, it could be silent for ten seconds after being switched on
  let left = randInt(4, 14);

  function stroke(t: number, dur: number, peak: number) {
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(rand(2600, 3600), t);
    bp.frequency.linearRampToValueAtTime(rand(3000, 4800), t + dur);
    const e = ctx.createGain();
    // a stroke swells and fades, with the paper's grain as a quick tremor
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(peak, t + Math.min(0.03, dur / 3));
    for (let x = t + 0.03; x < t + dur - 0.02; x += rand(0.018, 0.035)) e.gain.linearRampToValueAtTime(peak * rand(0.45, 1), x);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.15, 0.15);
    src.connect(bp).connect(e).connect(pan).connect(hp);
    src.start(t, rand(0, 3), dur + 0.05);
  }

  createTicker(
    ctx,
    (now, to) => {
      if (next < now - 0.5) next = now + rand(0.3, 1.2);
      while (next < to) {
        if (left <= 0) {
          // between phrases: thinking, turning the page a little
          left = randInt(4, 14);
          next += rand(1.2, 5) / (0.5 + v);
          continue;
        }
        const dot = Math.random() < 0.12;
        const dur = dot ? rand(0.03, 0.06) : rand(0.12, 0.45);
        stroke(next, dur, rand(0.18, 0.32) * (dot ? 1.4 : 1));
        left--;
        next += dur + (Math.random() < 0.15 ? rand(0.25, 0.6) : rand(0.04, 0.16)) / lerp(0.8, 1.4, v);
      }
    },
    bag,
  );
  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
