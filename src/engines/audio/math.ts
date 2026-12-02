/** Pure helpers (no Web Audio) so they can be unit-tested in node. */

export const VOLUME_EXPONENT = 1.6;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));

/** Perceptual slider -> linear gain. */
export const volumeCurve = (v: number) => Math.pow(clamp01(v), VOLUME_EXPONENT);

/** Exponential inter-arrival time (seconds) of a Poisson process with `rate` events/s. `u` in [0,1). */
export function poissonInterval(rate: number, u: number): number {
  if (!(rate > 0)) return Infinity;
  const x = Math.min(Math.max(u, 0), 0.999999);
  return -Math.log(1 - x) / rate;
}

export interface PoissonState {
  /** audio-clock time of the next event, 0 = unscheduled */
  next: number;
  /** rate the pending `next` was drawn with */
  rate: number;
}

/**
 * Lookahead scheduling step for a Poisson stream. Fires `fire(t)` for every
 * event with `now <= t < to` and returns nothing; mutates `state`.
 * Re-draws the pending event if the rate rose a lot (so turning a slider up
 * is audible immediately) or if the clock jumped past it (suspend/resume).
 */
export function advancePoisson(
  state: PoissonState,
  now: number,
  to: number,
  rate: number,
  fire: (t: number) => void,
  rnd: () => number = Math.random,
): void {
  if (!(rate > 0)) {
    state.next = 0;
    state.rate = 0;
    return;
  }
  if (state.next === 0 || state.next < now - 0.05 || rate > state.rate * 2) {
    state.next = now + poissonInterval(rate, rnd());
    state.rate = rate;
  }
  let guard = 0;
  while (state.next < to && guard++ < 500) {
    if (state.next >= now) fire(state.next);
    state.next += poissonInterval(rate, rnd());
    state.rate = rate;
  }
}

/* ---------- intensity -> character mappings ---------- */

/** Droplet rate (events/s) for rain: drizzle ~4/s, downpour ~110/s. */
export const rainDropRate = (i: number) => 3 + 110 * Math.pow(clamp01(i), 1.5);
/** Lowpass cutoff of the rain bed: dull drizzle -> bright downpour (still < 6 kHz). */
export const rainBedCutoff = (i: number) => lerp(2200, 5800, clamp01(i));
/** Crackles per second for fire. */
export const fireCrackleRate = (i: number) => 0.8 + 13 * clamp01(i);
/** Wave period in seconds: bigger sea = shorter, more energetic cycle. */
export const wavePeriod = (i: number) => lerp(11, 7, clamp01(i));
/** Bird phrases per second. */
export const birdPhraseRate = (i: number) => 0.08 + 0.5 * clamp01(i);
/** Cafe cup clinks per second. */
export const clinkRate = (i: number) => 0.05 + 0.3 * clamp01(i);
/** Page turns per second. */
export const pageRate = (i: number) => 0.04 + 0.4 * clamp01(i);
/** Number of crickets singing (1..4). */
export const cricketCount = (i: number) => (i <= 0 ? 0 : Math.min(4, 1 + Math.floor(clamp01(i) * 3.999)));

export type PrecipKindLike = "none" | "drizzle" | "rain" | "storm" | "snow";

/** Rain intensity actually rendered: slider, or live weather if it is raining outside. */
export function effectiveRain(
  mixRain: number,
  precip: { kind: PrecipKindLike; intensity: number } | null | undefined,
  follow: boolean,
): number {
  const base = clamp01(mixRain);
  if (!follow || !precip) return base;
  if (precip.kind === "none" || precip.kind === "snow") return base;
  // a "rain" report with tiny intensity should still be audible
  const w = clamp01(Math.max(precip.intensity, precip.kind === "storm" ? 0.8 : 0.15));
  return Math.max(base, w);
}

/** Should thunder (sound + flash) occur on its own? */
export const thunderCoupled = (rain: number, kind: PrecipKindLike | undefined) => kind === "storm" || rain > 0.7;

/** Seconds until the next coupled thunder, u in [0,1): 25..90 s. */
export const thunderDelay = (u: number) => lerp(25, 90, clamp01(u));
/** Seconds between slider-driven thunders: sparser at low slider. */
export const thunderSliderDelay = (v: number, u: number) => lerp(120, 25, clamp01(v)) * lerp(0.7, 1.4, clamp01(u));
