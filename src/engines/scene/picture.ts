/** Reading a picture's light and brightness, so the clock stays readable on whatever the backdrop is. */
export interface PictureLook {
  /** the picture's most saturated mid-bright colour, lifted to a light (used for the clock's hours, sparkles) */
  light: string;
  /** average brightness 0..1: pale pictures get a stronger shade, or dark type */
  brightness: number;
}

export const ANALYSIS_W = 48;
export const ANALYSIS_H = 27;

/** The maths behind readPicture, on RGBA bytes (so it can be tested without a canvas). */
export function analysePixels(d: ArrayLike<number>): PictureLook {
  let best = { score: -1, r: 255, g: 213, b: 154 };
  let lum = 0;
  const n = Math.floor(d.length / 4);
  for (let i = 0; i < n * 4; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2];
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    lum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (max < 110) continue; // too dark to read as light
    const sat = (max - min) / max;
    const score = sat * 2 + max / 255;
    if (score > best.score) best = { score, r, g, b };
  }
  // keep the hue, but make it a light (bright, gently saturated) so it reads on any picture
  const [h, sat] = toHsl(best.r, best.g, best.b);
  return { light: `hsl(${Math.round(h)} ${Math.round(Math.min(sat, 0.75) * 100)}% 80%)`, brightness: n ? lum / n : 0.3 };
}

/** Any drawable (image, bitmap, video frame, canvas). Falls back to a warm light on a canvas-less browser. */
export function readPicture(img: CanvasImageSource): PictureLook {
  const c = document.createElement("canvas");
  c.width = ANALYSIS_W;
  c.height = ANALYSIS_H;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return { light: "#ffd59a", brightness: 0.3 };
  g.drawImage(img, 0, 0, c.width, c.height);
  return analysePixels(g.getImageData(0, 0, c.width, c.height).data);
}

function toHsl(r: number, g: number, b: number): [number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return [h, s];
}
