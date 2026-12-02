import { daylight } from "../bridge/derive";
import type { PresenceLight, SceneParams } from "../bridge/types";
import type { FrameInput } from "./renderer";

const DEG = 180 / Math.PI;
/** The window faces south-west; azimuth (suncalc: from south, westward +) → screen x. */
const VIEW_AZ = Math.PI / 5;
const FOV = Math.PI * 0.85;
const azToX = (az: number) => 0.5 + (az - VIEW_AZ) / FOV;

/** Stable window slot on the near building row for each friend. */
export function presenceSlots(people: PresenceLight[]): number[] {
  const COLS = [28, 29, 30, 31, 32];
  const FLOORS = [8, 9, 10, 11, 12];
  const total = COLS.length * FLOORS.length;
  const used = new Set<number>();
  const out: number[] = [];
  for (const p of people.slice(0, 16)) {
    let h = 2166136261;
    for (let i = 0; i < p.userId.length; i++) h = Math.imul(h ^ p.userId.charCodeAt(i), 16777619);
    let slot = (h >>> 0) % total;
    while (used.has(slot)) slot = (slot + 1) % total;
    used.add(slot);
    const state = p.state === "focus" ? 0 : p.state === "break" ? 1 : 2;
    const tier = Math.min(1, Math.log10(1 + p.hours) / 2);
    out.push(COLS[slot % COLS.length], FLOORS[Math.floor(slot / COLS.length)], state, tier);
  }
  return out;
}

export function toFrameInput(p: SceneParams): FrameInput {
  return {
    sunAlt: p.sky.sunAltitude * DEG,
    sunX: azToX(p.sky.sunAzimuth),
    moonAlt: p.sky.moonAltitude * DEG,
    moonX: azToX(p.sky.moonAzimuth),
    moonPhase: p.sky.moonPhase,
    daylight: daylight(p.sky.sunAltitude),
    cloud: p.weather.cloud,
    fog: p.weather.fog,
    rain: p.weather.rain,
    snow: p.weather.snow,
    wind: p.weather.wind,
    lamp: p.lampOn ? 1 : 0,
    pixel: p.style === "pixel" ? 1 : 0,
    pointerX: p.pointer.x - 0.5,
    pointerY: p.pointer.y - 0.5,
    presence: presenceSlots(p.presence),
    quality: p.quality,
  };
}

/** Exponential smoothing toward the target so slider / weather changes ease in. */
export function smoothFrame(cur: FrameInput | null, target: FrameInput, dt: number): FrameInput {
  if (!cur) return target;
  const k = 1 - Math.exp(-dt * 1.6);
  const kFast = 1 - Math.exp(-dt * 6);
  const l = (a: number, b: number, kk = k) => a + (b - a) * kk;
  return {
    ...target,
    sunAlt: l(cur.sunAlt, target.sunAlt, kFast),
    sunX: l(cur.sunX, target.sunX, kFast),
    moonAlt: l(cur.moonAlt, target.moonAlt, kFast),
    moonX: l(cur.moonX, target.moonX, kFast),
    daylight: l(cur.daylight, target.daylight, kFast),
    cloud: l(cur.cloud, target.cloud),
    fog: l(cur.fog, target.fog),
    rain: l(cur.rain, target.rain),
    snow: l(cur.snow, target.snow),
    wind: l(cur.wind, target.wind),
    lamp: l(cur.lamp, target.lamp, kFast),
    pointerX: l(cur.pointerX, target.pointerX, kFast),
    pointerY: l(cur.pointerY, target.pointerY, kFast),
  };
}
