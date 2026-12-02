import { HUB_RMS, type AudioGraph } from "./graph";
import { rand } from "./math";

export interface Recipe {
  output: GainNode;
  /** 0..1: changes the *character* of the sound (rate, brightness...), engine applies volume separately */
  setIntensity(v: number): void;
  dispose(): void;
  /** one-shot events (thunder) */
  trigger?(strength: number): void;
}
export type RecipeFactory = (g: AudioGraph) => Recipe;

/** Collects nodes / timers so a recipe can be torn down in one call. */
export function createBag() {
  const nodes: AudioNode[] = [];
  const fns: (() => void)[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  return {
    track<T extends AudioNode>(n: T): T {
      nodes.push(n);
      return n;
    },
    onDispose(fn: () => void) {
      fns.push(fn);
    },
    /** run fn later (cleanup only, never audio timing); also runs on dispose */
    later(ms: number, fn: () => void) {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      fns.push(fn);
    },
    dispose() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const f of fns) {
        try {
          f();
        } catch {
          /* already disconnected */
        }
      }
      for (const n of nodes) {
        try {
          (n as unknown as { stop?: () => void }).stop?.();
        } catch {
          /* not started / already stopped */
        }
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    },
  };
}
export type Bag = ReturnType<typeof createBag>;

const LOOKAHEAD = 1.2;
/** Lookahead pump: the interval only wakes us up, event times come from the audio clock. */
export function createTicker(ctx: AudioContext, cb: (now: number, to: number) => void, bag: Bag) {
  const run = () => {
    if (ctx.state === "running") cb(ctx.currentTime, ctx.currentTime + LOOKAHEAD);
  };
  const id = setInterval(run, 250);
  bag.onDispose(() => clearInterval(id));
  run();
}

export function smooth(p: AudioParam, v: number, ctx: BaseAudioContext, tc = 0.3) {
  p.setTargetAtTime(v, ctx.currentTime, tc);
}

/** Click-free ramp from the current value. */
export function rampTo(p: AudioParam, v: number, ctx: BaseAudioContext, dur = 0.25) {
  const t = ctx.currentTime;
  const hold = (p as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam }).cancelAndHoldAtTime;
  if (hold) hold.call(p, t);
  else {
    const cur = p.value;
    p.cancelScheduledValues(t);
    p.setValueAtTime(cur, t);
  }
  p.linearRampToValueAtTime(v, t + dur);
}

export function node<T extends AudioNode>(bag: Bag, n: T): T {
  return bag.track(n);
}

export function biquad(ctx: AudioContext, bag: Bag, type: BiquadFilterType, freq: number, q = 0.707) {
  const f = bag.track(ctx.createBiquadFilter());
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}
export function gain(ctx: AudioContext, bag: Bag, v: number) {
  const g = bag.track(ctx.createGain());
  g.gain.value = v;
  return g;
}

/** Cheap stereo widening of a mono source (Haas delay on one side). */
export function widen(ctx: AudioContext, bag: Bag, src: AudioNode, dest: AudioNode, level = 0.75) {
  const l = bag.track(ctx.createStereoPanner());
  l.pan.value = -0.8;
  const r = bag.track(ctx.createStereoPanner());
  r.pan.value = 0.8;
  const d = bag.track(ctx.createDelay(0.05));
  d.delayTime.value = 0.013;
  const gl = gain(ctx, bag, level);
  const gr = gain(ctx, bag, level);
  src.connect(gl).connect(l).connect(dest);
  src.connect(d).connect(gr).connect(r).connect(dest);
}

/** Three fixed-pan buses (L, C, R) for per-event random placement without per-event panners. */
export function stereoBuses(ctx: AudioContext, bag: Bag, dest: AudioNode) {
  return [-0.7, 0, 0.7].map((p) => {
    const b = gain(ctx, bag, 1);
    const pan = bag.track(ctx.createStereoPanner());
    pan.pan.value = p;
    b.connect(pan).connect(dest);
    return b;
  });
}

/** Slow random modulation of `target` from lowpassed noise, ~`depth` (1 sigma) around its base value. */
export function noiseLfo(g: AudioGraph, bag: Bag, fc: number, depth: number, target: AudioParam) {
  const ctx = g.ctx;
  const lp = biquad(ctx, bag, "lowpass", fc, 0);
  const sigma = HUB_RMS * Math.sqrt((Math.PI / 2) * fc / (ctx.sampleRate / 2));
  const amp = gain(ctx, bag, depth / sigma);
  g.noise.white.connect(lp).connect(amp).connect(target);
  bag.onDispose(() => g.noise.white.disconnect(lp));
}

/** Connect a hub to `dest` and remember to disconnect on dispose. */
export function feed(g: AudioGraph, bag: Bag, color: "white" | "pink" | "brown", dest: AudioNode) {
  g.noise[color].connect(dest);
  bag.onDispose(() => g.noise[color].disconnect(dest));
}

/* ---------- procedural short buffers (cached per context) ---------- */
const cache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
export function cachedBuffer(ctx: BaseAudioContext, key: string, make: () => AudioBuffer) {
  let m = cache.get(ctx);
  if (!m) cache.set(ctx, (m = new Map()));
  let b = m.get(key);
  if (!b) m.set(key, (b = make()));
  return b;
}
export function makeBuffer(ctx: BaseAudioContext, seconds: number, fn: (t: number, i: number) => number) {
  const n = Math.max(1, Math.floor(seconds * ctx.sampleRate));
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = fn(i / ctx.sampleRate, i);
  return buf;
}
export const whiteNoiseBuffer = (ctx: BaseAudioContext) =>
  cachedBuffer(ctx, "white4s", () => makeBuffer(ctx, 4, () => Math.random() - 0.5));

/** Fire-and-forget buffer voice. */
export function playBuffer(
  ctx: AudioContext,
  buf: AudioBuffer,
  t: number,
  dest: AudioNode,
  o: { gain?: number; rate?: number; offset?: number } = {},
) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.playbackRate.value = o.rate ?? 1;
  const g = ctx.createGain();
  g.gain.value = o.gain ?? 1;
  s.connect(g).connect(dest);
  s.start(t, o.offset ?? 0);
}

/** Decaying sine partial(s): bells, clinks, droplet plinks. */
export function ping(
  ctx: AudioContext,
  t: number,
  freq: number,
  decay: number,
  peak: number,
  dest: AudioNode,
  attack = 0.003,
) {
  const o = ctx.createOscillator();
  o.frequency.value = freq;
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.linearRampToValueAtTime(peak, t + attack);
  e.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  o.connect(e).connect(dest);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
}

export const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
export { rand };
