/**
 * Generated backdrops: no picture, a gradient made live on the GPU (one small shader,
 * see renderer.ts). Each preset is four colours from deep to bright and a motion:
 * - flow: colours folding into each other like heat haze or ink in water
 * - lava: soft blobs rising and merging, a lava lamp
 * - bands: slow curtains of light across a dark sky
 * - still: a soft gradient that only breathes
 *
 * Scene ids are "gradient:<id>". "accent" takes its colours from the room's 主色.
 */
export type GradientMotion = "flow" | "lava" | "bands" | "still";

export interface GradientPreset {
  id: string;
  name: string;
  note: string;
  /** deep → bright (hex); for "accent" these are only the thumbnail's stand-ins */
  colors: [string, string, string, string];
  motion: GradientMotion;
  /** 1 = normal speed */
  speed: number;
  /** the backdrop's own light (sparkles, 跟著場景的光) */
  light: string;
  /** pale backdrops: dark type in the daytime, like the pale pixel scenes */
  ink?: { color: string; accent: string };
}

export const GRADIENT_PREFIX = "gradient:";

export const GRADIENTS: GradientPreset[] = [
  { id: "thermal", name: "熱感", note: "熱成像那樣流動", colors: ["#12002b", "#7a0f6b", "#f2542d", "#ffd23f"], motion: "flow", speed: 1, light: "#ff9a4d" },
  { id: "cotton", name: "棉花", note: "淡淡的粉藍", colors: ["#9bb7e6", "#c9b6f2", "#f6c6dd", "#fff1e6"], motion: "flow", speed: 0.6, light: "#f6a6c8", ink: { color: "#2b2440", accent: "#8a5cc2" } },
  { id: "lava", name: "熔岩燈", note: "慢慢浮起的團塊", colors: ["#16030a", "#5c0d1e", "#e2482b", "#ffb347"], motion: "lava", speed: 1, light: "#ff8a3d" },
  { id: "aurora", name: "極光", note: "夜空裡的光幕", colors: ["#020814", "#06304a", "#14b88a", "#b8f5d0"], motion: "bands", speed: 0.8, light: "#5ee0b0" },
  { id: "deepsea", name: "深海", note: "很深很靜的藍", colors: ["#01040d", "#04183a", "#0d4f8b", "#4fb3d9"], motion: "flow", speed: 0.5, light: "#5fb8e6" },
  { id: "dusk", name: "黃昏", note: "橘到紫的天色", colors: ["#140a26", "#4a1d5e", "#c4456b", "#f7a55c"], motion: "bands", speed: 0.5, light: "#f7a55c" },
  { id: "matcha", name: "抹茶", note: "安靜的綠", colors: ["#07120a", "#1d3b22", "#5d8a4e", "#c9dfa2"], motion: "still", speed: 0.5, light: "#a8cf7a" },
  { id: "accent", name: "主色", note: "用你選的主色", colors: ["#0b0a14", "#2a2360", "#5b4bd6", "#b9b0ff"], motion: "flow", speed: 0.7, light: "#9d8cff" },
];

export const isGradient = (sceneId: string) => sceneId.startsWith(GRADIENT_PREFIX);
export const getGradient = (sceneId: string) => GRADIENTS.find((g) => GRADIENT_PREFIX + g.id === sceneId) ?? GRADIENTS[0];

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

/**
 * How bright the backdrop reads overall (0..1, like the picture scenes' thumbnail reading):
 * the middle colours cover most of the screen, the extremes less. Pure (tested).
 */
export function gradientBrightness(colors: readonly string[]): number {
  const w = [0.2, 0.35, 0.3, 0.15];
  const l = colors.reduce((s, c, i) => s + lum(c) * w[i], 0);
  // perceived (≈ L*), so a mid-grey screen reads ~0.5
  return Math.min(1, Math.max(0, Math.cbrt(l) * 1.16 - 0.16));
}

/** A static picture of the preset (thumbnails, and the fallback without WebGL). */
export function gradientCss(colors: readonly string[], motion: GradientMotion): string {
  const [a, b, c, d] = colors;
  if (motion === "bands") return `radial-gradient(120% 60% at 30% 35%, ${c}cc, transparent 60%), radial-gradient(90% 50% at 75% 25%, ${d}88, transparent 55%), linear-gradient(180deg, ${a}, ${b})`;
  if (motion === "lava") return `radial-gradient(28% 22% at 30% 70%, ${d}, ${c} 55%, transparent 75%), radial-gradient(22% 18% at 70% 35%, ${c}, transparent 72%), linear-gradient(180deg, ${b}, ${a})`;
  return `radial-gradient(70% 70% at 20% 25%, ${d}, transparent 65%), radial-gradient(80% 80% at 85% 30%, ${c}, transparent 60%), radial-gradient(90% 90% at 50% 100%, ${b}, transparent 70%), ${a}`;
}
