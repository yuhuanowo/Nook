import type { AudioGraph } from "../graph";
import { cachedBuffer, createBag, createTicker, gain, makeBuffer, playBuffer, whiteNoiseBuffer, type Recipe } from "../kit";
import { advancePoisson, clamp01, pageRate, rand, type PoissonState } from "../math";

export function pages(g: AudioGraph): Recipe {
  const ctx = g.ctx;
  const bag = createBag();
  const output = bag.track(ctx.createGain());
  const bus = gain(ctx, bag, 0.6);
  bus.connect(output);
  let v = 0;
  const tickBuf = cachedBuffer(ctx, "paper", () => makeBuffer(ctx, 0.02, (t) => (Math.random() * 2 - 1) * Math.exp(-t / 0.004) * 0.4));

  function turn(t: number) {
    const dur = rand(0.28, 0.6);
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(rand(900, 1400), t);
    bp.frequency.exponentialRampToValueAtTime(rand(2200, 3400), t + dur * 0.5);
    bp.frequency.exponentialRampToValueAtTime(rand(1200, 1800), t + dur);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(rand(0.3, 0.55), t + dur * 0.35);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.5, 0.5);
    src.connect(bp).connect(e).connect(pan).connect(bus);
    src.start(t, rand(0, 3), dur + 0.05);
    const n = Math.floor(rand(2, 6));
    for (let i = 0; i < n; i++) playBuffer(ctx, tickBuf, t + rand(0, dur), bus, { gain: rand(0.1, 0.3), rate: rand(0.7, 1.4) });
  }

  const st: PoissonState = { next: 0, rate: 0 };
  createTicker(ctx, (now, to) => advancePoisson(st, now, to, pageRate(v), turn), bag);
  return { output, setIntensity: (x) => void (v = clamp01(x)), dispose: () => bag.dispose() };
}
