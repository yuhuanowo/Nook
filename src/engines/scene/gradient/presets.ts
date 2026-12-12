/**
 * Generated backdrops: no picture, a scene painted live on the GPU (renderer.ts, one
 * fragment shader per preset in shaders.ts). Each preset is a small study of one look —
 * heat seen through a thermal camera, a lava lamp, a dusk sky over a lake, the aurora,
 * pastel cumulus, rain on a window at night, the deep sea, and a mesh gradient in your 主色 — with its own
 * curated palette (six stops, mixed in OKLab).
 *
 * Scene ids are "gradient:<id>".
 */
export type GradientShader = "thermal" | "lava" | "dusk" | "aurora" | "cotton" | "rainglass" | "deepsea" | "mesh";

export interface GradientPreset {
  id: string;
  name: string;
  note: string;
  shader: GradientShader;
  /** six stops, deep → bright (hex). For "accent" these are only stand-ins until the 主色 is read. */
  palette: [string, string, string, string, string, string];
  /** 1 = the preset's own calm pace */
  speed: number;
  /** the backdrop's own light (sparkles, 跟著場景的光) */
  light: string;
  /** pale backdrops: dark type while it's light out, like the pale pixel scenes */
  ink?: { color: string; accent: string };
  /** a still CSS stand-in (first paint, and without WebGL) */
  css: string;
}

export const GRADIENT_PREFIX = "gradient:";

export const GRADIENTS: GradientPreset[] = [
  {
    id: "thermal",
    name: "熱感",
    note: "熱成像的等溫線",
    shader: "thermal",
    // inferno: black → violet → crimson → orange → gold → white-hot
    palette: ["#000004", "#320a5e", "#781c6d", "#c73e4c", "#f78212", "#fcffa4"],
    speed: 1,
    light: "#f78212",
    css: "radial-gradient(40% 50% at 62% 60%, #f78212, #c73e4c 40%, transparent 70%), radial-gradient(60% 60% at 25% 30%, #781c6d, transparent 70%), #12041f",
  },
  {
    id: "lava",
    name: "熔岩燈",
    note: "慢慢浮起、黏在一起又分開",
    shader: "lava",
    palette: ["#0c0208", "#2a0618", "#6e0f22", "#d2381c", "#ff8a1f", "#ffd27a"],
    speed: 1,
    light: "#ff8a1f",
    css: "radial-gradient(18% 22% at 42% 62%, #ffb347, #d2381c 60%, transparent 72%), radial-gradient(14% 16% at 60% 30%, #ff8a1f, #a8231c 60%, transparent 72%), radial-gradient(80% 60% at 50% 100%, #6e0f22, transparent 70%), #14030c",
  },
  {
    id: "dusk",
    name: "黃昏",
    note: "太陽剛落到山後",
    shader: "dusk",
    palette: ["#0b1030", "#2b2160", "#7a3b7d", "#e0607a", "#ff9f5a", "#ffe0a3"],
    speed: 1,
    light: "#ff9f5a",
    css: "radial-gradient(30% 20% at 68% 68%, #ffe0a3, #ff9f5a 30%, transparent 70%), linear-gradient(180deg, #0b1030 0%, #2b2160 30%, #7a3b7d 55%, #e0607a 70%, #ff9f5a 78%, #1a1030 79%)",
  },
  {
    id: "aurora",
    name: "極光",
    note: "星空下的光幕",
    shader: "aurora",
    palette: ["#01040b", "#061a2e", "#0f6e5c", "#2fe0a0", "#7ee0ff", "#c08cff"],
    speed: 1,
    light: "#2fe0a0",
    css: "radial-gradient(70% 30% at 45% 45%, #2fe0a0aa, transparent 70%), radial-gradient(50% 20% at 60% 30%, #c08cff55, transparent 70%), linear-gradient(180deg, #01040b, #061a2e 75%, #02060c 76%)",
  },
  {
    id: "cotton",
    name: "棉花",
    note: "傍晚粉色的雲",
    shader: "cotton",
    palette: ["#8fa6d9", "#b4b3e8", "#d8c2ec", "#f3c9dc", "#ffe3d6", "#fffaf4"],
    speed: 1,
    light: "#f3a6c8",
    ink: { color: "#2b2440", accent: "#7a4fb8" },
    css: "radial-gradient(45% 35% at 30% 55%, #fffaf4, #f3c9dc 60%, transparent 75%), radial-gradient(50% 30% at 75% 40%, #ffe3d6, transparent 70%), linear-gradient(180deg, #8fa6d9, #d8c2ec 60%, #ffe3d6)",
  },
  {
    id: "rainglass",
    name: "雨夜玻璃",
    note: "窗上的雨滴、遠方的燈",
    shader: "rainglass",
    // night: deep blue glass; the lights: amber, coral, warm white, teal
    palette: ["#03050c", "#0b1426", "#16304a", "#1fc8c4", "#ff6f2c", "#ffc35c"],
    speed: 1,
    light: "#ff9a4a",
    css: "radial-gradient(12% 16% at 30% 40%, #ff9a4a88, transparent 70%), radial-gradient(10% 14% at 66% 55%, #2fb3b866, transparent 70%), radial-gradient(14% 18% at 52% 30%, #ffe2b055, transparent 70%), linear-gradient(180deg, #0b1426, #03050c)",
  },
  {
    id: "deepsea",
    name: "深海",
    note: "水面的光紋和光束",
    shader: "deepsea",
    palette: ["#000510", "#021633", "#063a63", "#0f6d94", "#4fc3d9", "#d6fbff"],
    speed: 1,
    light: "#4fc3d9",
    css: "linear-gradient(170deg, transparent 30%, #4fc3d922 40%, transparent 50%), linear-gradient(180deg, #0f6d94, #063a63 35%, #021633 70%, #000510)",
  },
  {
    id: "accent",
    name: "主色",
    note: "你的主色做成的漸層",
    shader: "mesh",
    palette: ["#0b0a14", "#1d1840", "#3b2f8a", "#6a55e0", "#9d8cff", "#d6ceff"],
    speed: 1,
    light: "#9d8cff",
    css: "radial-gradient(60% 60% at 25% 30%, #6a55e0, transparent 70%), radial-gradient(55% 55% at 80% 70%, #9d8cff99, transparent 70%), #1d1840",
  },
];

export const isGradient = (sceneId: string) => sceneId.startsWith(GRADIENT_PREFIX);
export const getGradient = (sceneId: string) => GRADIENTS.find((g) => GRADIENT_PREFIX + g.id === sceneId) ?? GRADIENTS[0];

/* ---------- colour ---------- */

const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** "#rrggbb" → linear sRGB 0..1 */
export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [toLin(((n >> 16) & 255) / 255), toLin(((n >> 8) & 255) / 255), toLin((n & 255) / 255)];
}

/** "#rrggbb" → OKLab (L, a, b): palettes are mixed there, so hues stay clean in between. Pure (tested). */
export function hexToOklab(hex: string): [number, number, number] {
  const [r, g, b] = hexToLinear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/**
 * How bright a palette reads overall (0..1), weighted towards the middle stops that cover
 * most of the screen. Only a first guess: the renderer measures the real picture. Pure (tested).
 */
export function gradientBrightness(palette: readonly string[]): number {
  const w = [0.1, 0.2, 0.25, 0.25, 0.12, 0.08];
  return Math.min(1, Math.max(0, palette.reduce((s, c, i) => s + hexToOklab(c)[0] * (w[i] ?? 0), 0)));
}
