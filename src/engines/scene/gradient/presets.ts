/**
 * Generated backdrops: abstract colour fields, nothing depicted. Two families:
 * - 「柔光」 (family "soft"): large soft masses of colour that drift and fold into each
 *   other, with fine grain — Paper Shaders' MeshGradient (@paper-design/shaders,
 *   Apache-2.0; see THIRD_PARTY_NOTICES.md);
 * - 「流動」 (family "flow"): the first generated gradients (v1), colours folding like heat
 *   haze or ink in water — our own small shader (flow.ts), kept exactly as they looked.
 * Each preset is a mood: a curated palette and how it moves.
 *
 * Scene ids are "gradient:<id>".
 */
export interface MeshMotion {
  /** organic distortion of the colour spots (0..1) */
  distortion: number;
  /** vortex distortion (0..1) */
  swirl: number;
  /** Paper's speed; ours are slow (0.1–0.25) */
  speed: number;
  /** where in the motion it starts, so every mood has its own composition */
  frame: number;
  /** degrees */
  rotation: number;
  /** grain on the edges of the shapes, and the film grain over everything */
  grainMixer: number;
  grainOverlay: number;
}

export interface GradientPreset {
  family: "soft";
  id: string;
  name: string;
  note: string;
  /** 4–6 colours (hex). For "accent" these are only stand-ins until the 主色 is read. */
  colors: string[];
  /** after dark (sun below the horizon) the colours ease to these instead (same count) */
  night?: string[];
  motion: MeshMotion;
  /** the backdrop's own light (sparkles, 跟著場景的光) */
  light: string;
  /** pale backdrops: dark type while it's light out, like the pale pixel scenes */
  ink?: { color: string; accent: string };
}

export const GRADIENT_PREFIX = "gradient:";

const m = (o: Partial<MeshMotion> & Pick<MeshMotion, "frame" | "rotation">): MeshMotion => ({ distortion: 0.8, swirl: 0.2, speed: 0.18, grainMixer: 0.12, grainOverlay: 0.1, ...o });

export const SOFT_GRADIENTS: GradientPreset[] = (
  [
    {
      id: "thermal",
      name: "熱感", // i18n: keep
      note: "流動的暖色", // i18n: keep
      colors: ["#1a0626", "#6e1650", "#d2403a", "#f58a2c", "#ffd36e"],
      motion: m({ distortion: 0.85, swirl: 0.2, speed: 0.2, frame: 12000, rotation: 0 }),
      light: "#f58a2c",
    },
    {
      id: "cotton",
      name: "棉花", // i18n: keep
      note: "粉、淡紫和天空藍", // i18n: keep
      colors: ["#a9bdf2", "#cdb8f2", "#f2bfd9", "#ffd7cb", "#fff1e8"],
      night: ["#17143a", "#2e2a63", "#55457f", "#7d6aa6", "#b7a5d4"],
      motion: m({ distortion: 0.7, swirl: 0.3, speed: 0.15, frame: 52000, rotation: 120, grainOverlay: 0.08 }),
      light: "#f3a6c8",
      ink: { color: "#2b2440", accent: "#7a4fb8" },
    },
    {
      id: "lava",
      name: "熔岩燈", // i18n: keep
      note: "黏黏的暖色慢慢融在一起", // i18n: keep
      // two deep spots keep it from going flat orange: hot masses move through dark wine
      colors: ["#160309", "#b8301f", "#4a0a17", "#f4782a", "#ffb85a", "#2a050f"],
      motion: m({ distortion: 1, swirl: 0.55, speed: 0.12, frame: 88000, rotation: 200 }),
      light: "#f98a2e",
    },
    {
      id: "aurora",
      name: "極光", // i18n: keep
      note: "綠和紫的光幕", // i18n: keep
      colors: ["#03070f", "#0b3d47", "#17b88c", "#6be3c0", "#8f6cf0"],
      motion: m({ distortion: 0.9, swirl: 0.15, speed: 0.16, frame: 31000, rotation: 90 }),
      light: "#17b88c",
    },
    {
      id: "deepsea",
      name: "深海", // i18n: keep
      note: "很深的藍綠", // i18n: keep
      colors: ["#020814", "#06284a", "#0b6276", "#2b9aa8", "#7fd6d0"],
      motion: m({ distortion: 0.6, swirl: 0.4, speed: 0.14, frame: 64000, rotation: 300 }),
      light: "#2b9aa8",
    },
    {
      id: "dusk",
      name: "黃昏", // i18n: keep
      note: "蜜桃、玫瑰和紫", // i18n: keep
      colors: ["#24143e", "#7f3b72", "#d8657a", "#ff9f7c", "#ffd3ab"],
      motion: m({ distortion: 0.75, swirl: 0.25, speed: 0.17, frame: 23000, rotation: 40 }),
      light: "#ff9f7c",
    },
    {
      id: "nightfog",
      name: "夜霧", // i18n: keep
      note: "冷冷的深藍灰", // i18n: keep
      colors: ["#060a12", "#14223a", "#2b4660", "#55768f", "#9fb8cb"],
      motion: m({ distortion: 0.8, swirl: 0.5, speed: 0.1, frame: 77000, rotation: 250 }),
      light: "#9fb8cb",
    },
    {
      id: "accent",
      name: "主色", // i18n: keep
      note: "你的主色做成的漸層", // i18n: keep
      colors: ["#14113a", "#3b2f8a", "#6a55e0", "#9d8cff", "#d6ceff"],
      motion: m({ distortion: 0.8, swirl: 0.2, speed: 0.18, frame: 5000, rotation: 160 }),
      light: "#9d8cff",
    },
  ] as Omit<GradientPreset, "family">[]
).map((g) => ({ ...g, family: "soft" as const }));

/** 「流動」: v1's flow presets, colours and pace exactly as in the first version */
export interface FlowPreset {
  family: "flow";
  id: string;
  name: string;
  note: string;
  /** four colours, deep → bright. For "flow-accent" these are only stand-ins until the 主色 is read. */
  colors: [string, string, string, string];
  speed: number;
  light: string;
  ink?: { color: string; accent: string };
}

export const FLOW_GRADIENTS: FlowPreset[] = [
  { family: "flow", id: "flow-thermal", name: "流金", note: "熱成像那樣流動", colors: ["#12002b", "#7a0f6b", "#f2542d", "#ffd23f"], speed: 1, light: "#ff9a4d" } /* i18n: keep */,
  {
    family: "flow",
    id: "flow-cotton",
    name: "粉雲", /* i18n: keep */
    note: "淡淡的粉藍", /* i18n: keep */
    colors: ["#9bb7e6", "#c9b6f2", "#f6c6dd", "#fff1e6"],
    speed: 0.6,
    light: "#f6a6c8",
    ink: { color: "#2b2440", accent: "#8a5cc2" },
  } /* i18n: keep */,
  { family: "flow", id: "flow-deepsea", name: "潮汐", note: "很深很靜的藍", colors: ["#01040d", "#04183a", "#0d4f8b", "#4fb3d9"], speed: 0.5, light: "#5fb8e6" } /* i18n: keep */,
  { family: "flow", id: "flow-accent", name: "流色", note: "用你選的主色流動", colors: ["#0b0a14", "#2a2360", "#5b4bd6", "#b9b0ff"], speed: 0.7, light: "#9d8cff" } /* i18n: keep */,
];

export type Backdrop = GradientPreset | FlowPreset;

/** every generated backdrop: 柔光 first, then 流動 */
export const GRADIENTS: Backdrop[] = [...SOFT_GRADIENTS, ...FLOW_GRADIENTS];

/** Presets that no longer exist, and the mood closest to each (a saved choice moves there). */
export const GRADIENT_ALIASES: Record<string, string> = { silk: "aurora", matcha: "aurora", rainglass: "nightfog" };

/** A scene id with a removed preset replaced by its closest mood (other ids unchanged). */
export const migrateSceneId = (sceneId: string) => {
  if (!sceneId.startsWith(GRADIENT_PREFIX)) return sceneId;
  const to = GRADIENT_ALIASES[sceneId.slice(GRADIENT_PREFIX.length)];
  return to ? GRADIENT_PREFIX + to : sceneId;
};

export const isGradient = (sceneId: string) => sceneId.startsWith(GRADIENT_PREFIX);
export const getGradient = (sceneId: string): Backdrop => GRADIENTS.find((g) => GRADIENT_PREFIX + g.id === migrateSceneId(sceneId)) ?? GRADIENTS[0];

/** A still CSS picture of a backdrop (first paint, thumbnails, and without WebGL). */
export const backdropCss = (b: Backdrop, colors: readonly string[] = b.colors) => (b.family === "flow" ? flowCssOf(colors) : gradientCss(colors));

/** v1's still picture of a flow preset */
const flowCssOf = (colors: readonly string[]) => {
  const [a, b, c, d] = colors;
  return `radial-gradient(70% 70% at 20% 25%, ${d}, transparent 65%), radial-gradient(80% 80% at 85% 30%, ${c}, transparent 60%), radial-gradient(90% 90% at 50% 100%, ${b}, transparent 70%), ${a}`;
};

/** A still CSS picture of the colours of a 柔光 preset. */
export function gradientCss(colors: readonly string[]): string {
  const [a, b, c, d, e = d] = colors;
  return `radial-gradient(70% 80% at 78% 22%, ${e}, transparent 62%), radial-gradient(60% 70% at 85% 80%, ${c}, transparent 65%), radial-gradient(70% 70% at 18% 70%, ${b}, transparent 70%), radial-gradient(50% 60% at 40% 30%, ${d}99, transparent 70%), ${a}`;
}

/* ---------- colour ---------- */

const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** "#rrggbb" → OKLab (L, a, b): colours are mixed there, so hues stay clean in between. Pure (tested). */
export function hexToOklab(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  const [r, g, b] = [toLin(((n >> 16) & 255) / 255), toLin(((n >> 8) & 255) / 255), toLin((n & 255) / 255)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s];
}

/** OKLab → "#rrggbb" (clamped to sRGB). Pure (tested). */
export function oklabToHex([L, a, b]: readonly number[]): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s];
  return `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, toSrgb(Math.max(0, v)))) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Mix two equal-length colour lists in OKLab (t 0 → a, 1 → b). Pure (tested). */
export function mixColors(a: readonly string[], b: readonly string[], t: number): string[] {
  return a.map((c, i) => {
    const x = hexToOklab(c);
    const y = hexToOklab(b[i] ?? c);
    return oklabToHex(x.map((v, k) => v + (y[k] - v) * t));
  });
}

/** Lift a colour list's chroma in OKLab (the dark-mode 主色 scale is muted). Pure. */
export const liftChroma = (colors: readonly string[], k: number) => colors.map((c) => oklabToHex(hexToOklab(c).map((v, i) => (i === 0 ? v : v * k))));

/**
 * How bright the colours read overall (0..1, mean OKLab lightness). Only a first guess: the
 * stage measures the real picture. Pure (tested).
 */
export function gradientBrightness(colors: readonly string[]): number {
  return Math.min(1, Math.max(0, colors.reduce((s, c) => s + hexToOklab(c)[0], 0) / colors.length));
}
