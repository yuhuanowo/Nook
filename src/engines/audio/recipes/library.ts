import type { AudioGraph } from "../graph";
import { advancePoisson, clamp01, rand, randInt, type PoissonState } from "../math";
import { biquad, cachedBuffer, createBag, createTicker, feed, gain, makeBuffer, playBuffer, whiteNoiseBuffer, widen, type Recipe } from "../kit";

// a soft step on a carpeted floor
const step = (ctx: AudioContext) => cachedBuffer(ctx, "libStep", () => makeBuffer(ctx, 0.12, (t) => (Math.sin(2 * Math.PI * 70 * t) * 0.7 + (Math.random() * 2 - 1) * 0.15) * Math.exp(-t / 0.025)));

/** 圖書館: a big quiet room — its low air, someone walking by now and then, a page turned, a chair moved. */
export function library(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  let v = 0;

  const lp = biquad(ctx, bag, "lowpass", 260, 0.4);
  const room = gain(ctx, bag, 0.12);
  feed(g, bag, "pink", lp);
  lp.connect(room);
  widen(ctx, bag, room, output, 0.9);

  const near = biquad(ctx, bag, "lowpass", 2500, 0.5);
  const events = gain(ctx, bag, 0.8);
  near.connect(events).connect(output);

  function walk(t: number) {
    const n = randInt(5, 10);
    const pan = ctx.createStereoPanner();
    const from = rand(-0.8, 0.8);
    pan.pan.setValueAtTime(from, t);
    pan.pan.linearRampToValueAtTime(-from * 0.5, t + n * 0.55);
    pan.connect(near);
    for (let i = 0; i < n; i++) playBuffer(ctx, step(ctx), t + i * rand(0.48, 0.6), pan, { gain: rand(0.25, 0.45) * Math.sin((Math.PI * (i + 0.5)) / n), rate: rand(0.9, 1.1) });
  }

  function page(t: number) {
    const dur = rand(0.3, 0.55);
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(rand(1000, 1500), t);
    bp.frequency.exponentialRampToValueAtTime(rand(2400, 3200), t + dur * 0.5);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(rand(0.08, 0.14), t + dur * 0.35);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.9, 0.9);
    src.connect(bp).connect(e).connect(pan).connect(near);
    src.start(t, rand(0, 3), dur + 0.05);
  }

  function chair(t: number) {
    const dur = rand(0.3, 0.7);
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(rand(90, 140), t);
    o.frequency.linearRampToValueAtTime(rand(150, 220), t + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 700;
    bp.Q.value = 2;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(0.025, t + 0.05);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.8, 0.8);
    o.connect(bp).connect(e).connect(pan).connect(near);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  const walks: PoissonState = { next: 0, rate: 0 };
  const pages: PoissonState = { next: 0, rate: 0 };
  const chairs: PoissonState = { next: 0, rate: 0 };
  createTicker(
    ctx,
    (now, to) => {
      advancePoisson(walks, now, to, 0.012 + 0.04 * v, walk);
      advancePoisson(pages, now, to, 0.03 + 0.12 * v, page);
      advancePoisson(chairs, now, to, 0.005 + 0.02 * v, chair);
    },
    bag,
  );
  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
