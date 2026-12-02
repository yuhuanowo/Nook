import type { SpriteScene } from "./types";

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
  dim: 0.32,
  thumb: "/scenes/sakura-river/thumb.png",
  credit: {
    title: "animated cityscape background/wallpaper",
    author: "kotnaszynce",
    url: "https://opengameart.org/content/animated-cityscape-backgroundwallpaper",
    license: "CC0 1.0",
  },
};

export const SPRITE_SCENES: SpriteScene[] = [RAINY_WINDOW, SAKURA_RIVER];
export const getSpriteScene = (id: string) => SPRITE_SCENES.find((s) => s.id === id) ?? RAINY_WINDOW;
