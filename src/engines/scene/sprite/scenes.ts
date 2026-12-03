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
  dim: 0.15,
  thumb: "/scenes/mountain-dusk/thumb.png",
  credit: { title: "Mountain at Dusk Background", author: "ansimuz", url: "https://opengameart.org/content/mountain-at-dusk-background", license: "CC0 1.0" },
};

export const AUTUMN_FOREST: SpriteScene = {
  id: "autumn-forest",
  name: "秋日森林",
  width: 272,
  height: 160,
  frameMs: 100,
  frameCount: 22,
  loop: [0, 21],
  depicts: "day",
  layers: [{ id: "bg", src: "/scenes/autumn-forest/sheet.png", kind: "loop" }],
  hotspots: [
    { id: "canopy", x: 60, y: 40, label: "樹梢（鳥鳴）", action: "sound", sound: "birds" },
    { id: "trunk", x: 166, y: 70, label: "老樹（風聲）", action: "sound", sound: "wind" },
    { id: "light", x: 228, y: 120, label: "林間光（開始專注）", action: "timer" },
  ],
  presence: row(272, 146),
  focus: { x: 136, y: 75 },
  focusPortrait: { x: 150, y: 75 },
  dim: 0.3,
  thumb: "/scenes/autumn-forest/thumb.png",
  credit: { title: "Forest Background", author: "ansimuz", url: "https://opengameart.org/content/forest-background", license: "CC0 1.0" },
};

export const SPACE_COCKPIT: SpriteScene = {
  id: "space-cockpit",
  name: "星艦駕駛艙",
  width: 360,
  height: 120,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "any",
  sheltered: true,
  layers: [{ id: "bg", src: "/scenes/space-cockpit/bg.png", kind: "static" }],
  hotspots: [
    { id: "pilot", x: 253, y: 47, label: "駕駛座（開始專注）", action: "timer" },
    { id: "screen", x: 100, y: 77, label: "儀表板（鍵盤聲）", action: "sound", sound: "keyboard" },
    { id: "galaxy", x: 116, y: 30, label: "星系（棕噪音）", action: "sound", sound: "brown" },
  ],
  presence: [
    { x: 40, y: 20 }, { x: 170, y: 14 }, { x: 300, y: 18 }, { x: 70, y: 46 }, { x: 205, y: 40 }, { x: 330, y: 50 }, { x: 150, y: 52 }, { x: 20, y: 60 },
  ],
  focus: { x: 200, y: 60 },
  focusPortrait: { x: 230, y: 50 },
  dim: 0.2,
  thumb: "/scenes/space-cockpit/thumb.png",
  credit: { title: "Lo-fi Girl Goes on a Space Journey", author: "Viachaslau Vaitsenok / VoyPix", url: "https://opengameart.org/content/lo-fi-girl-goes-on-a-space-journey", license: "CC-BY 4.0" },
};

export const UNDERWATER: SpriteScene = {
  id: "underwater",
  name: "海底",
  width: 576,
  height: 324,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "day",
  sheltered: true,
  layers: layers("underwater", ["0-water", "1-fish", "2-rocks-back", "3-seabed", "4-rocks-front"], [0, 1, 1, 2, 3]),
  hotspots: [
    { id: "fish", x: 288, y: 166, label: "魚群（海浪聲）", action: "sound", sound: "waves" },
    { id: "coral", x: 90, y: 297, label: "珊瑚（溪流聲）", action: "sound", sound: "stream" },
    { id: "blue", x: 355, y: 225, label: "藍魚（開始專注）", action: "timer" },
  ],
  presence: row(576, 260, 10),
  focus: { x: 288, y: 170 },
  focusPortrait: { x: 288, y: 170 },
  dim: 0.15,
  thumb: "/scenes/underwater/thumb.png",
  credit: { title: "Underwater World Pixel Background", author: "CraftPix.net", url: "https://opengameart.org/content/underwater-world-pixel-background", license: "OGA-BY 3.0" },
};

export const SNOW_MOUNTAIN: SpriteScene = {
  id: "snow-mountain",
  name: "雪山",
  width: 576,
  height: 324,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "day",
  layers: layers("snow-mountain", ["0-sky", "1-clouds", "2-mountain", "3-trees", "4-snow"], [0, 1, 1, 2, 3]),
  hotspots: [
    { id: "pine", x: 279, y: 198, label: "雪松（風聲）", action: "sound", sound: "wind" },
    { id: "rock", x: 365, y: 284, label: "大石（開始專注）", action: "timer" },
    { id: "cloud", x: 500, y: 86, label: "雲（白噪音）", action: "sound", sound: "white" },
  ],
  presence: row(576, 270, 10),
  focus: { x: 280, y: 160 },
  focusPortrait: { x: 280, y: 170 },
  dim: 0.25,
  thumb: "/scenes/snow-mountain/thumb.png",
  credit: { title: "Winter Pixel Art Background With Mountain", author: "CraftPix.net", url: "https://opengameart.org/content/winter-pixel-art-background-with-mountain", license: "OGA-BY 3.0" },
};

export const VILLAGE: SpriteScene = {
  id: "village",
  name: "鄉間小屋",
  width: 576,
  height: 324,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "day",
  layers: layers("village", ["0-sky", "1-field", "2-tree-cow", "3-house"], [0, 1, 2, 3]),
  hotspots: [
    { id: "house", x: 473, y: 207, label: "小屋（今天要讀的）", action: "tasks" },
    { id: "cow", x: 148, y: 220, label: "牛（鳥鳴）", action: "sound", sound: "birds" },
    { id: "tree", x: 176, y: 81, label: "蘋果樹（風聲）", action: "sound", sound: "wind" },
  ],
  // the house windows first, then along the path
  presence: [{ x: 396, y: 196 }, { x: 420, y: 196 }, { x: 444, y: 196 }, { x: 432, y: 120 }, ...row(576, 290, 6)],
  focus: { x: 300, y: 190 },
  focusPortrait: { x: 430, y: 190 },
  dim: 0.25,
  thumb: "/scenes/village/thumb.png",
  credit: { title: "Village landscape Pixel Art Background", author: "CraftPix.net", url: "https://opengameart.org/content/village-landscape-pixel-art-background", license: "OGA-BY 3.0" },
};

export const CITY_NIGHT: SpriteScene = {
  id: "city-night",
  name: "城市星夜",
  width: 240,
  height: 135,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "night",
  layers: layers("city-night", ["0-sky", "1-far-buildings", "2-bridge", "3-near-buildings"], [0, 1, 2, 3]),
  hotspots: [
    { id: "bridge", x: 120, y: 94, label: "大橋（城市聲）", action: "sound", sound: "cafe" },
    { id: "tower", x: 200, y: 60, label: "大樓（開始專注）", action: "timer" },
  ],
  presence: [{ x: 30, y: 100 }, { x: 70, y: 110 }, { x: 150, y: 104 }, { x: 186, y: 96 }, { x: 214, y: 110 }, { x: 100, y: 118 }, { x: 52, y: 88 }, { x: 228, y: 84 }],
  focus: { x: 120, y: 70 },
  focusPortrait: { x: 130, y: 70 },
  dim: 0.15,
  thumb: "/scenes/city-night/thumb.png",
  credit: { title: "City Parallax pixel art", author: "Gustavo Saraiva", url: "https://opengameart.org/content/city-parallax-pixel-art", license: "CC0 1.0" },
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
  dim: 0.2,
  thumb: "/scenes/red-cliffs/thumb.png",
  credit: { title: "Mountain Dusk Parallax background", author: "ansimuz", url: "https://ansimuz.itch.io/mountain-dusk-parallax-background", license: "CC0 1.0" },
};

export const SPRITE_SCENES: SpriteScene[] = [
  RAINY_WINDOW,
  SAKURA_RIVER,
  MOUNTAIN_DUSK,
  AUTUMN_FOREST,
  RED_CLIFFS,
  SNOW_MOUNTAIN,
  VILLAGE,
  CITY_NIGHT,
  DUSK_CITY,
  UNDERWATER,
  SPACE_COCKPIT,
];
export const getSpriteScene = (id: string) => SPRITE_SCENES.find((s) => s.id === id) ?? RAINY_WINDOW;

/** No art: a charcoal backdrop with drawn contour lines, where the clock is the whole picture. */
export const MINIMAL_ID = "minimal";
export const isMinimal = (id: string) => id === MINIMAL_ID;
export const sceneName = (id: string) => (isMinimal(id) ? "極簡" : getSpriteScene(id).name);
