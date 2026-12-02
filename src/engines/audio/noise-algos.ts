/**
 * Reference noise generators (white / pink "Paul Kellet" / brown). Used for the
 * AudioBuffer fallback and as the spec the worklet source is tested against.
 * Gains are calibrated so every colour has an RMS of roughly HUB_RMS.
 */
export type NoiseColor = "white" | "pink" | "brown";
export const NOISE_COLORS: NoiseColor[] = ["white", "pink", "brown"];

/** Target RMS of every noise hub. Recipes rely on this to size LFO depths. */
export const HUB_RMS = 0.25;
export const NOISE_GAIN: Record<NoiseColor, number> = { white: 0.43, pink: 1.29, brown: 1.25 };

export function createNoiseState() {
  return { b0: 0, b1: 0, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0, brown: 0 };
}
export type NoiseState = ReturnType<typeof createNoiseState>;

/** One frame of all three colours from one white sample w in [-1,1]. */
export function noiseFrame(s: NoiseState, w: number, out: [number, number, number]) {
  s.b0 = 0.99886 * s.b0 + w * 0.0555179;
  s.b1 = 0.99332 * s.b1 + w * 0.0750759;
  s.b2 = 0.969 * s.b2 + w * 0.153852;
  s.b3 = 0.8665 * s.b3 + w * 0.3104856;
  s.b4 = 0.55 * s.b4 + w * 0.5329522;
  s.b5 = -0.7616 * s.b5 - w * 0.016898;
  const pink = (s.b0 + s.b1 + s.b2 + s.b3 + s.b4 + s.b5 + s.b6 + w * 0.5362) * 0.11;
  s.b6 = w * 0.115926;
  s.brown = (s.brown + 0.02 * w) / 1.02;
  out[0] = w * NOISE_GAIN.white;
  out[1] = pink * NOISE_GAIN.pink;
  out[2] = s.brown * NOISE_GAIN.brown * 3.5;
}

/** Make `data` (length L + X) loop seamlessly with an equal-power crossfade; returns length L. */
export function makeLoopable(data: Float32Array, xfade: number): Float32Array {
  const L = data.length - xfade;
  const out = new Float32Array(L);
  out.set(data.subarray(0, L));
  for (let i = 0; i < xfade; i++) {
    const a = (i / xfade) * (Math.PI / 2);
    out[i] = data[i] * Math.sin(a) + data[L + i] * Math.cos(a);
  }
  return out;
}

export function renderNoise(color: NoiseColor, seconds: number, sampleRate: number, xfadeSeconds = 1.5): Float32Array {
  const xf = Math.floor(xfadeSeconds * sampleRate);
  const n = Math.floor(seconds * sampleRate) + xf;
  const s = createNoiseState();
  const f: [number, number, number] = [0, 0, 0];
  const raw = new Float32Array(n);
  const idx = color === "white" ? 0 : color === "pink" ? 1 : 2;
  // warm-up so filters are in steady state
  for (let i = 0; i < 4000; i++) noiseFrame(s, Math.random() * 2 - 1, f);
  for (let i = 0; i < n; i++) {
    noiseFrame(s, Math.random() * 2 - 1, f);
    raw[i] = f[idx];
  }
  return makeLoopable(raw, xf);
}
