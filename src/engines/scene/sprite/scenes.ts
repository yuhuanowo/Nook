import type { SpriteScene } from "./types";
import { SCENES_1041 } from "./scenes-1041";

const base = "/scenes/rainy-window/";
const L = (n: string) => base + n + ".png";

export const RAINY_WINDOW: SpriteScene = {
  id: "rainy-window",
  name: "雨夜窗邊",
  width: 320,
  height: 180,
  frameMs: 100,
  frameCount: 43,
  loop: [8, 42], // LoopInfo.txt: "main loop from 9-43" (1-based)
  thunder: [0, 7], // "thunder striking loop from 1-8"
  depicts: "night",
  layers: [
    { id: "bg", src: L("layer0_BG"), kind: "loop" },
    { id: "tree0", src: L("layer1_tree0"), kind: "static", depth: 1 },
    { id: "lightning", src: L("layer2_lightning"), kind: "thunder", depth: 1 },
    { id: "tree1", src: L("layer3_tree1"), kind: "static", depth: 2 },
    { id: "rain0", src: L("layer4_rain0"), kind: "loop", rain: 1, depth: 2 },
    { id: "tree2", src: L("layer5_tree2"), kind: "static", depth: 3 },
    { id: "rain1", src: L("layer6_rain1"), kind: "loop", rain: 2, depth: 3 },
    { id: "tree3", src: L("layer7_tree3"), kind: "static", depth: 4 },
    { id: "rain2", src: L("layer8_rain2"), kind: "loop", rain: 3, depth: 4 },
    { id: "window", src: L("layer9_window"), kind: "static" },
    { id: "bookshelf", src: L("layer10_bookshelf"), kind: "static" },
    { id: "candle", src: L("layer11_candle"), kind: "static" },
    // layer12/13 (soft/hard-light candle VFX) are left out: over this blue wall they
    // composite to olive green. A drawn warm glow (below) replaces them.
    { id: "fire", src: L("layer14_fire"), kind: "loop", light: true },
    { id: "thunder-mul", src: L("layer15_thunderVFX_Multiply_BlendMode"), kind: "thunder", blend: "multiply" },
    { id: "thunder-scr", src: L("layer16_thunderVFX_Screen_BlendMode"), kind: "thunder", blend: "screen" },
  ],
  hotspots: [
    { id: "candle", x: 44, y: 84, label: "燭火（開關燭光與營火聲）", action: "lamp" },
    { id: "window", x: 236, y: 118, label: "窗戶（開窗聽雨更清楚）", action: "window" },
    { id: "books", x: 12, y: 40, label: "書櫃（今天要讀的）", action: "tasks" },
  ],
  focus: { x: 160, y: 90 },
  focusPortrait: { x: 74, y: 90 }, // candle + left pane instead of the mullion
  // distant lit windows / lanterns in the forest beyond the glass
  presence: [
    { x: 118, y: 118 }, { x: 205, y: 112 }, { x: 150, y: 126 }, { x: 240, y: 124 }, { x: 96, y: 104 },
    { x: 178, y: 104 }, { x: 262, y: 108 }, { x: 132, y: 98 }, { x: 222, y: 96 }, { x: 160, y: 112 },
  ],
  glows: [
    { x: 44, y: 82, r: 46, color: "255,170,90", strength: 0.34 },
    { x: 44, y: 82, r: 14, color: "255,214,150", strength: 0.3 },
  ],
  light: "#f6b866",
  dim: 0.15,
  thumb: base + "thumb.png",
  credit: {
    title: "Rainy By Window",
    author: "jaymeehuynh (Fading Pixels)",
    url: "https://opengameart.org/content/animated-lofi-pixel-art-background-320x180",
    license: "CC0 1.0",
  },
};

export const SAKURA_RIVER: SpriteScene = {
  id: "sakura-river",
  name: "櫻花河岸",
  width: 256,
  height: 128,
  frameMs: 130,
  frameCount: 24,
  loop: [0, 23],
  depicts: "day",
  layers: [{ id: "bg", src: "/scenes/sakura-river/sheet.png", kind: "loop" }],
  hotspots: [
    { id: "bench", x: 120, y: 80, label: "長椅（開始專注）", action: "timer" },
    { id: "tree", x: 40, y: 34, label: "櫻花樹（風聲）", action: "sound", sound: "wind" },
    { id: "train", x: 226, y: 66, label: "電車（城市聲）", action: "sound", sound: "cafe" },
  ],
  // lanterns along the riverside railing and on the far bank
  presence: [
    { x: 150, y: 62 }, { x: 200, y: 62 }, { x: 100, y: 62 }, { x: 175, y: 74 }, { x: 228, y: 74 },
    { x: 126, y: 74 }, { x: 70, y: 62 }, { x: 214, y: 50 }, { x: 160, y: 50 }, { x: 246, y: 62 },
  ],
  focus: { x: 128, y: 64 },
  focusPortrait: { x: 104, y: 64 },
  light: "#ffb3c4",
  dim: 0.32,
  thumb: "/scenes/sakura-river/thumb.png",
  credit: {
    title: "animated cityscape background/wallpaper",
    author: "kotnaszynce",
    url: "https://opengameart.org/content/animated-cityscape-backgroundwallpaper",
    license: "CC0 1.0",
  },
};

/* ---- scenes added 2026-12: licensed packs prepared under public/scenes/<id>/ (see CREDITS.md in each) ---- */

const layers = (id: string, names: string[], depths: number[]) =>
  names.map((n, i) => ({ id: n, src: `/scenes/${id}/${n}.png`, kind: "static" as const, depth: depths[i] }));

/** a soft row of lights low in the frame for study-room presence when the art has no windows to use */
const row = (w: number, y: number, n = 8) => Array.from({ length: n }, (_, i) => ({ x: Math.round(((i + 1) * w) / (n + 1)), y }));

export const MOUNTAIN_DUSK: SpriteScene = {
  id: "mountain-dusk",
  name: "山間黃昏",
  width: 272,
  height: 160,
  frameMs: 100,
  frameCount: 46,
  loop: [0, 45],
  depicts: "dusk",
  layers: [{ id: "bg", src: "/scenes/mountain-dusk/sheet.png", kind: "loop" }],
  hotspots: [
    { id: "moon", x: 135, y: 41, label: "月亮（蟲鳴）", action: "sound", sound: "crickets" },
    { id: "pines", x: 100, y: 130, label: "松林（風聲）", action: "sound", sound: "wind" },
    { id: "peak", x: 64, y: 83, label: "山頂（開始專注）", action: "timer" },
  ],
  presence: row(272, 142),
  focus: { x: 136, y: 80 },
  focusPortrait: { x: 136, y: 70 },
  light: "#f4e6c4",
  dim: 0.15,
  thumb: "/scenes/mountain-dusk/thumb.png",
  credit: { title: "Mountain at Dusk Background", author: "ansimuz", url: "https://opengameart.org/content/mountain-at-dusk-background", license: "CC0 1.0" },
};

export const DUSK_CITY: SpriteScene = {
  id: "dusk-city",
  name: "暮色城市",
  width: 250,
  height: 141,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "dusk",
  layers: layers(
    "dusk-city",
    ["0-sky", "1-skyline-far", "2-skyline-mid", "3-haze-far", "4-skyline-near", "5-haze-near", "6-skyline-front", "7-lights"],
    [0, 1, 1, 2, 2, 3, 3, 4],
  ),
  hotspots: [
    { id: "tower", x: 166, y: 59, label: "高塔（開始專注）", action: "timer" },
    { id: "windows", x: 30, y: 96, label: "窗光（咖啡廳）", action: "sound", sound: "cafe" },
  ],
  presence: [{ x: 18, y: 100 }, { x: 52, y: 110 }, { x: 96, y: 104 }, { x: 140, y: 112 }, { x: 188, y: 100 }, { x: 222, y: 108 }, { x: 120, y: 92 }, { x: 74, y: 94 }],
  focus: { x: 125, y: 60 },
  focusPortrait: { x: 150, y: 60 },
  light: "#ffc98a",
  dim: 0.25,
  thumb: "/scenes/dusk-city/thumb.png",
  credit: { title: "FREE Pixel Art - City Parallax Background", author: "karsiori", url: "https://karsiori.itch.io/free-pixel-art-city-background-pack", license: "CC0 1.0" },
};

export const RED_CLIFFS: SpriteScene = {
  id: "red-cliffs",
  name: "紅岩月夜",
  width: 320,
  height: 240,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "dusk",
  layers: layers("red-cliffs", ["0-sky", "1-far-clouds", "2-far-mountains", "3-near-clouds", "4-mountains", "5-trees"], [0, 1, 1, 2, 2, 3]),
  hotspots: [
    { id: "moon", x: 165, y: 45, label: "月亮（蟲鳴）", action: "sound", sound: "crickets" },
    { id: "rock", x: 245, y: 130, label: "紅岩（風聲）", action: "sound", sound: "wind" },
    { id: "cloud", x: 65, y: 80, label: "晚霞（開始專注）", action: "timer" },
  ],
  presence: row(320, 212),
  focus: { x: 160, y: 110 },
  focusPortrait: { x: 150, y: 110 },
  light: "#ff9a5c",
  dim: 0.2,
  thumb: "/scenes/red-cliffs/thumb.png",
  credit: { title: "Mountain Dusk Parallax background", author: "ansimuz", url: "https://ansimuz.itch.io/mountain-dusk-parallax-background", license: "CC0 1.0" },
};

export const SPRITE_SCENES: SpriteScene[] = [RAINY_WINDOW, ...SCENES_1041, SAKURA_RIVER, MOUNTAIN_DUSK, RED_CLIFFS, DUSK_CITY];
export const getSpriteScene = (id: string) => SPRITE_SCENES.find((s) => s.id === id) ?? RAINY_WINDOW;

/** No art: a charcoal backdrop with drawn contour lines, where the clock is the whole picture. */
export const MINIMAL_ID = "minimal";
export const isMinimal = (id: string) => id === MINIMAL_ID;
export const sceneName = (id: string) => (isMinimal(id) ? "極簡" : id.startsWith("local:") ? id.slice(6).replace(/^_Gallery_/, "").replace(/\.[a-z0-9]+$/i, "") : getSpriteScene(id).name);
