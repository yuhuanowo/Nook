/**
 * How the sky lights a scene, from the sun's altitude (degrees) — so the room
 * follows the real sunrise and sunset where you are, through the whole arc:
 * blue hour, golden hour, full day, deep night. Pure numbers; the player paints them.
 */

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 outside [a, d], 1 between b and c, smooth ramps in between */
const band = (a: number, b: number, c: number, d: number, x: number) => smooth(a, b, x) * (1 - smooth(c, d, x));

export interface SkyLight {
  /** 0 night … 1 full day (drives the type colour too) */
  day: number;
  /** warm low sun around sunrise / sunset */
  golden: number;
  /** cool light just before sunrise / after sunset */
  blue: number;
  /** deep night (well past dusk) */
  deep: number;
}

export function skyLight(sunAltDeg: number): SkyLight {
  return {
    day: smooth(-6, 10, sunAltDeg),
    golden: band(-4, 1, 6, 14, sunAltDeg),
    blue: band(-16, -10, -6, -2, sunAltDeg),
    deep: 1 - smooth(-16, -6, sunAltDeg),
  };
}
