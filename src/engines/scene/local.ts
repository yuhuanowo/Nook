"use client";

import { create } from "zustand";
import { sceneText } from "./text";

/** Scenes from public/local-scenes (dev machine only; see /api/local-scenes). Ids look like "local:<file>". */
export const LOCAL_PREFIX = "local:";
export const isLocalScene = (id: string) => id.startsWith(LOCAL_PREFIX);
export const localFile = (id: string) => id.slice(LOCAL_PREFIX.length);
export const localSrc = (file: string) => `/local-scenes/${encodeURIComponent(file)}`;
/** "你的圖 3" — file names like _Gallery_b_b07 mean nothing to a reader; the order does. */
export const localName = (file: string, all?: string[]) => {
  const i = all ? all.indexOf(file) : -1;
  return i >= 0 ? sceneText("local.numbered", { n: i + 1 }) : file.replace(/^_Gallery_/, "").replace(/\.[a-z0-9]+$/i, "");
};

export const useLocalScenes = create<{ files: string[]; loaded: boolean; load: () => void }>()((set, get) => ({
  files: [],
  loaded: false,
  load: () => {
    if (get().loaded) return;
    set({ loaded: true });
    fetch("/api/local-scenes")
      .then((r) => r.json())
      .then((files: string[]) => set({ files }))
      .catch(() => {});
  },
}));

/**
 * Read a picture for two things: its light (the most saturated mid-bright colour,
 * used for the clock's hours and the sparkles) and how bright it is overall, so
 * pale scenes get a stronger shade behind the clock.
 */
export function readPicture(img: HTMLImageElement): { light: string; brightness: number } {
  const c = document.createElement("canvas");
  c.width = 48;
  c.height = 27;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return { light: "#ffd59a", brightness: 0.3 };
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let best = { score: -1, r: 255, g: 213, b: 154 };
  let lum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      gg = d[i + 1],
      b = d[i + 2];
    const max = Math.max(r, gg, b),
      min = Math.min(r, gg, b);
    lum += (0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255;
    if (max < 110) continue; // too dark to read as light
    const sat = (max - min) / max;
    const score = sat * 2 + max / 255;
    if (score > best.score) best = { score, r, g: gg, b };
  }
  // keep the hue, but make it a light (bright, gently saturated) so it reads on any picture
  const [h, sat] = toHsl(best.r, best.g, best.b);
  return { light: `hsl(${Math.round(h)} ${Math.round(Math.min(sat, 0.75) * 100)}% 80%)`, brightness: lum / (d.length / 4) };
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
