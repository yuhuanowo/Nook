import { GRADIENTS, GRADIENT_PREFIX, getGradient, isGradient } from "../gradient/presets";
import type { SpriteScene } from "./types";
import { getSiteScenes } from "./site-registry";
import { currentLang } from "@/i18n/translator";
import { sceneText } from "../text";
import { customSceneName } from "@/lib/scenes/registry";
import { isCustomScene } from "@/lib/scenes/types";

const base = "/scenes/rainy-window/";
const L = (n: string) => base + n + ".png";

export const RAINY_WINDOW: SpriteScene = {
  id: "rainy-window",
  name: "雨夜窗邊", // i18n: keep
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
    { id: "window", x: 236, y: 118, label: "窗戶（開關，聲音變悶或變清楚）", action: "window" } /* i18n: keep */,
    { id: "glass", x: 112, y: 42, label: "窗上的雨", action: "sound", sound: "rain" } /* i18n: keep */,
    { id: "sky", x: 205, y: 30, label: "遠處的雷", action: "sound", sound: "thunder" } /* i18n: keep */,
    { id: "lamp", x: 44, y: 84, label: "燭火（開關燈光）", action: "lamp" } /* i18n: keep */,
    { id: "shelf", x: 20, y: 110, label: "書架（翻書聲）", action: "sound", sound: "pages" } /* i18n: keep */,
    { id: "books", x: 20, y: 40, label: "今天的任務", action: "tasks" } /* i18n: keep */,
  ],
  focus: { x: 160, y: 90 },
  focusPortrait: { x: 74, y: 90 }, // candle + left pane instead of the mullion
  // distant lit windows / lanterns in the forest beyond the glass
  presence: [
    { x: 118, y: 118 },
    { x: 205, y: 112 },
    { x: 150, y: 126 },
    { x: 240, y: 124 },
    { x: 96, y: 104 },
    { x: 178, y: 104 },
    { x: 262, y: 108 },
    { x: 132, y: 98 },
    { x: 222, y: 96 },
    { x: 160, y: 112 },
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
  name: "櫻花河岸", // i18n: keep
  width: 256,
  height: 128,
  frameMs: 130,
  frameCount: 24,
  loop: [0, 23],
  depicts: "day",
  layers: [{ id: "bg", src: "/scenes/sakura-river/sheet.png", kind: "loop" }],
  hotspots: [
    { id: "people", x: 120, y: 80, label: "河邊的人（開始專注）", action: "timer" } /* i18n: keep */,
    { id: "tree", x: 40, y: 34, label: "櫻花樹的風", action: "sound", sound: "wind" } /* i18n: keep */,
    { id: "train", x: 226, y: 66, label: "電車與城市", action: "sound", sound: "cafe" } /* i18n: keep */,
    { id: "river", x: 200, y: 98, label: "河水", action: "sound", sound: "stream" } /* i18n: keep */,
  ],
  // lanterns along the riverside railing and on the far bank
  presence: [
    { x: 150, y: 62 },
    { x: 200, y: 62 },
    { x: 100, y: 62 },
    { x: 175, y: 74 },
    { x: 228, y: 74 },
    { x: 126, y: 74 },
    { x: 70, y: 62 },
    { x: 214, y: 50 },
    { x: 160, y: 50 },
    { x: 246, y: 62 },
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

const layers = (id: string, names: string[], depths: number[]) => names.map((n, i) => ({ id: n, src: `/scenes/${id}/${n}.png`, kind: "static" as const, depth: depths[i] }));

/** a soft row of lights low in the frame for study-room presence when the art has no windows to use */
const row = (w: number, y: number, n = 8) => Array.from({ length: n }, (_, i) => ({ x: Math.round(((i + 1) * w) / (n + 1)), y }));

export const MOUNTAIN_DUSK: SpriteScene = {
  id: "mountain-dusk",
  name: "山間黃昏", // i18n: keep
  width: 272,
  height: 160,
  frameMs: 100,
  frameCount: 46,
  loop: [0, 45],
  depicts: "dusk",
  layers: [{ id: "bg", src: "/scenes/mountain-dusk/sheet.png", kind: "loop" }],
  hotspots: [
    { id: "forest", x: 100, y: 140, label: "林子裡的蟲", action: "sound", sound: "crickets" } /* i18n: keep */,
    { id: "clouds", x: 60, y: 30, label: "山風", action: "sound", sound: "wind" } /* i18n: keep */,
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
  name: "暮色城市", // i18n: keep
  width: 250,
  height: 141,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "dusk",
  layers: layers("dusk-city", ["0-sky", "1-skyline-far", "2-skyline-mid", "3-haze-far", "4-skyline-near", "5-haze-near", "6-skyline-front", "7-lights"], [0, 1, 1, 2, 2, 3, 3, 4]),
  hotspots: [
    { id: "street", x: 30, y: 96, label: "街上（城市聲）", action: "sound", sound: "cafe" } /* i18n: keep */,
    { id: "traffic", x: 125, y: 130, label: "車流", action: "sound", sound: "brown" } /* i18n: keep */,
    { id: "sky", x: 60, y: 20, label: "高樓間的風", action: "sound", sound: "wind" } /* i18n: keep */,
  ],
  presence: [
    { x: 18, y: 100 },
    { x: 52, y: 110 },
    { x: 96, y: 104 },
    { x: 140, y: 112 },
    { x: 188, y: 100 },
    { x: 222, y: 108 },
    { x: 120, y: 92 },
    { x: 74, y: 94 },
  ],
  focus: { x: 125, y: 60 },
  focusPortrait: { x: 150, y: 60 },
  light: "#ffc98a",
  dim: 0.25,
  thumb: "/scenes/dusk-city/thumb.png",
  credit: { title: "FREE Pixel Art - City Parallax Background", author: "karsiori", url: "https://karsiori.itch.io/free-pixel-art-city-background-pack", license: "CC0 1.0" },
};

export const RED_CLIFFS: SpriteScene = {
  id: "red-cliffs",
  name: "紅岩月夜", // i18n: keep
  width: 320,
  height: 240,
  frameMs: 1000,
  frameCount: 1,
  loop: [0, 0],
  depicts: "dusk",
  layers: layers("red-cliffs", ["0-sky", "1-far-clouds", "2-far-mountains", "3-near-clouds", "4-mountains", "5-trees"], [0, 1, 1, 2, 2, 3]),
  hotspots: [
    { id: "forest", x: 80, y: 200, label: "林子裡的蟲", action: "sound", sound: "crickets" } /* i18n: keep */,
    { id: "clouds", x: 245, y: 130, label: "山谷的風", action: "sound", sound: "wind" } /* i18n: keep */,
  ],
  presence: row(320, 212),
  focus: { x: 160, y: 110 },
  focusPortrait: { x: 150, y: 110 },
  light: "#ff9a5c",
  dim: 0.2,
  thumb: "/scenes/red-cliffs/thumb.png",
  credit: { title: "Mountain Dusk Parallax background", author: "ansimuz", url: "https://ansimuz.itch.io/mountain-dusk-parallax-background", license: "CC0 1.0" },
};

/** The scenes that ship with Nook. More come from scene packs the site's admin imports (see site-registry.ts). */
export const SPRITE_SCENES: SpriteScene[] = [RAINY_WINDOW, SAKURA_RIVER, MOUNTAIN_DUSK, RED_CLIFFS, DUSK_CITY];
/** built-in first, then the site's, in the admin's order */
export const allSpriteScenes = (): SpriteScene[] => [...SPRITE_SCENES, ...getSiteScenes()];
/** An id nobody has (a pack not imported yet, a scene removed) shows the default, and the choice itself is left alone. */
export const getSpriteScene = (id: string) => SPRITE_SCENES.find((s) => s.id === id) ?? getSiteScenes().find((s) => s.id === id) ?? RAINY_WINDOW;
export const isSpriteScene = (id: string) => allSpriteScenes().some((s) => s.id === id);

/** A scene's name in the room's language: the catalogue for built-in ones, the pack's own words for the rest. */
export const spriteName = (sc: SpriteScene, lang = currentLang()) => (sc.names ? sc.names[lang] : sceneText(`sprites.${sc.id}`));
export const hotspotLabel = (sc: SpriteScene, h: { id: string; labels?: { "zh-TW": string; en: string } }, lang = currentLang()) =>
  h.labels ? h.labels[lang] : sceneText(`hotspots.${sc.id}.${h.id}`);

/** No art: a charcoal backdrop with drawn contour lines, where the clock is the whole picture. */
export const MINIMAL_ID = "minimal";
/** every scene that can be picked (not local pictures): for 隨機 and the like */
export const allSceneIds = () => [MINIMAL_ID, ...allSpriteScenes().map((s) => s.id), ...GRADIENTS.map((g) => GRADIENT_PREFIX + g.id)];
export const isMinimal = (id: string) => id === MINIMAL_ID;
export const sceneName = (id: string) =>
  isMinimal(id)
    ? sceneText("minimal")
    : isGradient(id)
      ? sceneText(`gradients.${getGradient(id).id}.name`)
      : isCustomScene(id)
        ? customSceneName(id) || sceneText("custom.fallback")
        : spriteName(getSpriteScene(id));
