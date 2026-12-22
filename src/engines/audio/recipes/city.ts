import type { AudioGraph } from "../graph";
import { advancePoisson, clamp01, rand, type PoissonState } from "../math";
import { biquad, createBag, createTicker, feed, gain, noiseLfo, whiteNoiseBuffer, widen, type Recipe } from "../kit";

/** 城市: a window over a street — distant traffic swelling and easing, a car passing now and then, a far-off horn. */
export function city(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  const lp = biquad(ctx, bag, "lowpass", 650, 0.5);
  const traffic = gain(ctx, bag, 0.35);
  feed(g, bag, "pink", lp);
  lp.connect(traffic);
  widen(ctx, bag, traffic, output, 0.8);
  noiseLfo(g, bag, 0.07, 0.1, traffic.gain);

  function car(t: number) {
    const dur = rand(2.5, 5);
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(rand(350, 500), t);
    bp.frequency.linearRampToValueAtTime(rand(700, 1000), t + dur * 0.5);
    bp.frequency.linearRampToValueAtTime(rand(300, 450), t + dur);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(rand(0.12, 0.25), t + dur * 0.5);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pan = ctx.createStereoPanner();
    const from = Math.random() < 0.5 ? -0.8 : 0.8;
    pan.pan.setValueAtTime(from, t);
    pan.pan.linearRampToValueAtTime(-from, t + dur);
    src.connect(bp).connect(e).connect(pan).connect(output);
    src.start(t, rand(0, 3), dur + 0.05);
  }

  function horn(t: number) {
    const dur = rand(0.25, 0.6);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(0.02, t + 0.03);
    e.gain.setValueAtTime(0.02, t + dur - 0.05);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const far = ctx.createBiquadFilter();
    far.type = "lowpass";
    far.frequency.value = 1200;
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.7, 0.7);
    for (const f of [rand(380, 420), rand(470, 510)]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.connect(far);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    far.connect(e).connect(pan).connect(output);
  }

  const cars: PoissonState = { next: 0, rate: 0 };
  const horns: PoissonState = { next: 0, rate: 0 };
  createTicker(
    ctx,
    (now, to) => {
      advancePoisson(cars, now, to, 0.05 + 0.25 * v, car);
      advancePoisson(horns, now, to, 0.004 + 0.02 * v, horn);
    },
    bag,
  );
  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
