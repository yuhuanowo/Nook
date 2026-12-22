import { MAX_EDGE, NAME_MAX, PIXEL_ART_EDGE, THUMB_EDGE } from "./limits";

/** the size to draw a still at: never larger than it is, at most `max` on the long side */
export function fitWithin(w: number, h: number, max = MAX_EDGE): { width: number; height: number; scale: number } {
  const long = Math.max(w, h);
  if (long <= max) return { width: w, height: h, scale: 1 };
  const scale = max / long;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), scale };
}

export const thumbSize = (w: number, h: number) => fitWithin(w, h, THUMB_EDGE);

/** small pictures are taken to be pixel art, so they are enlarged without smoothing */
export const looksPixelArt = (w: number, h: number) => Math.max(w, h) <= PIXEL_ART_EDGE;

export const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** CSS object-position for a focus point, so the important part survives the crop */
export const focusPosition = (x: number, y: number) => `${Math.round(clamp01(x) * 100)}% ${Math.round(clamp01(y) * 100)}%`;

/** a pointer inside a box as a focus point */
export function focusFromPointer(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }) {
  return { x: clamp01((clientX - rect.left) / (rect.width || 1)), y: clamp01((clientY - rect.top) / (rect.height || 1)) };
}

export const GRID = [0, 0.5, 1] as const;
/** the cell of the 3x3 picker a focus point is closest to */
export function nearestCell(x: number, y: number): { col: number; row: number } {
  const near = (v: number) => (v < 1 / 3 ? 0 : v < 2 / 3 ? 1 : 2);
  return { col: near(clamp01(x)), row: near(clamp01(y)) };
}

/** "IMG_0423.JPG" -> "IMG 0423"; the name shown until the person writes their own */
export function cleanName(fileName: string): string {
  const base = fileName
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[_.\-+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(base).slice(0, NAME_MAX).join("").trim();
}

/** a name from someone's keyboard: no control characters, one line, capped */
export function tidyName(name: string): string {
  return Array.from(
    name
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, NAME_MAX)
    .join("")
    .trim();
}
