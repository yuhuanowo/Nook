/**
 * Layered pixel-art scene format (Aseprite "array" spritesheets, frames laid
 * out horizontally). One manifest per scene in ./scenes/.
 */

export type Blend = "source-over" | "soft-light" | "hard-light" | "multiply" | "screen";

export interface SpriteLayer {
  id: string;
  src: string;
  blend?: Blend;
  /**
   * static  – any frame looks the same (drawn from frame 0)
   * loop    – follows the main loop
   * thunder – only visible while a lightning strike plays
   */
  kind: "static" | "loop" | "thunder";
  /** parallax strength in native pixels at full pointer deflection (sign = direction) */
  depth?: number;
  /** rain layer order: 1 = far (appears first) … 3 = near */
  rain?: 1 | 2 | 3;
  /** belongs to the lamp/candle — fades with lampOn */
  light?: boolean;
}

export interface Hotspot {
  id: string;
  /** native-pixel coordinates in the scene */
  x: number;
  y: number;
  label: string;
  /** a site scene (pack) names its spots in every language; the built-in ones are in the scene catalogue */
  labels?: { "zh-TW": string; en: string };
  action: "lamp" | "window" | "sound" | "tasks" | "timer";
  /** for action "sound" */
  sound?: string;
}

export interface SpriteScene {
  id: string;
  name: string;
  /** set for scenes that come from a pack: their name in each language (built-in ones are in the scene catalogue) */
  names?: { "zh-TW": string; en: string };
  /** from a scene pack the site's admin imported, not from the repository */
  site?: true;
  /** the pack's name, for the admin */
  pack?: string;
  width: number;
  height: number;
  frameMs: number;
  frameCount: number;
  /** spritesheet grid width in frames (long animations wrap into rows); default: one row */
  columns?: number;
  /** inclusive [start, end] frame range of the idle loop */
  loop: [number, number];
  /** inclusive [start, end] frame range of a lightning strike, if the scene has one */
  thunder?: [number, number];
  /** which part of the day the art depicts; other times get a gentle grade */
  depicts: "night" | "day" | "dusk" | "any";
  layers: SpriteLayer[];
  hotspots: Hotspot[];
  /** where other people in a study room appear (native px), first come first served */
  presence?: { x: number; y: number }[];
  /** warm light pools drawn over the art (follow the lamp, flicker) */
  glows?: { x: number; y: number; r: number; color: string; strength: number }[];
  /** indoor / underwater / space: the weather never shows as rain on this art */
  sheltered?: boolean;
  /** the room's own light — tints the clock's hours and the hotspot sparkles */
  light: string;
  /**
   * pale art: while it's light out, type sits on the picture in dark ink instead
   * of white over a darkened picture (which turns pastels to grey). `color` is the
   * text, `accent` the clock's hours. At night (graded darker) white type returns.
   */
  ink?: { color: string; accent: string };
  /** black overlay 0..0.6 so white type stays readable on this art (Flocus `--opac`) */
  dim: number;
  /** 16:9 still for pickers */
  thumb: string;
  /** centre of interest in native px — phones crop around this */
  focus: { x: number; y: number };
  /** centre of interest when the screen is taller than wide (phones) */
  focusPortrait?: { x: number; y: number };
  credit: { title: string; author: string; url: string; license: string; licenses?: { "zh-TW": string; en: string } };
  /** season shown in the art — the picker groups by it */
  season?: "spring" | "summer" | "autumn" | "winter";
}
