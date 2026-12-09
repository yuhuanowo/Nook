"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Cell } from "./grid";

export type WidgetId =
  | "clock"
  | "today"
  | "task"
  | "exam"
  | "notes"
  | "weather"
  | "music"
  | "sounds"
  | "countdown"
  | "alarm"
  | "week"
  | "calendar"
  | "quote"
  | "together";
/** off · on the 時鐘 page (the home screen) · on screen in every mode */
export type WidgetShow = "off" | "home" | "always";
/** small 1×1 · medium 2×1 · large 2×2 (iOS / macOS widget families) */
export type SizeKey = "s" | "m" | "l";
/** a grid cell (see grid.ts) */
export type WidgetPos = Cell;

export const WIDGET_IDS: WidgetId[] = ["clock", "today", "task", "exam", "notes", "weather", "music", "sounds", "countdown", "alarm", "week", "calendar", "quote", "together"];

export const DEFAULT_SHOW: Record<WidgetId, WidgetShow> = {
  // the home screen already has the big clock; a glance at the day, the task and the sky
  clock: "off",
  today: "home",
  task: "home",
  exam: "off",
  notes: "off",
  weather: "home",
  music: "off",
  sounds: "off",
  countdown: "off",
  alarm: "off",
  week: "off",
  calendar: "off",
  quote: "off",
  together: "off",
};

/** a widget's own settings (iOS "Edit Widget"): option key → chosen value */
export type WidgetOpts = Record<string, string>;

interface WidgetState {
  show: Record<WidgetId, WidgetShow>;
  /** chosen size per widget (falls back to the widget's default) */
  size: Partial<Record<WidgetId, SizeKey>>;
  /** per-widget options */
  opts: Partial<Record<WidgetId, WidgetOpts>>;
  /** the order of the 時鐘 page's stack (newest last) */
  order: WidgetId[];
  /** null = not placed yet: it takes the first free cell (right-hand column, top down) */
  pos: Partial<Record<WidgetId, WidgetPos | null>>;
  /** edit mode (iOS jiggle / macOS "Edit Widgets"): not persisted */
  editing: boolean;
  setShow: (id: WidgetId, v: WidgetShow) => void;
  setSize: (id: WidgetId, s: SizeKey) => void;
  setOpt: (id: WidgetId, key: string, value: string) => void;
  place: (id: WidgetId, p: WidgetPos | null) => void;
  placeAll: (p: Partial<Record<WidgetId, WidgetPos>>) => void;
  resetPositions: () => void;
  setEditing: (v: boolean) => void;
}

export const useWidgets = create<WidgetState>()(
  persist(
    (set) => ({
      show: DEFAULT_SHOW,
      size: {},
      opts: {},
      order: [],
      pos: {},
      editing: false,
      setShow: (id, v) =>
        set((s) => ({
          show: { ...s.show, [id]: v },
          // joining the home stack puts it at the end
          order: v === "off" ? s.order.filter((x) => x !== id) : s.order.includes(id) ? s.order : [...s.order, id],
        })),
      setSize: (id, v) => set((s) => ({ size: { ...s.size, [id]: v } })),
      setOpt: (id, key, value) => set((s) => ({ opts: { ...s.opts, [id]: { ...s.opts[id], [key]: value } } })),
      place: (id, p) => set((s) => ({ pos: { ...s.pos, [id]: p } })),
      placeAll: (p) => set((s) => ({ pos: { ...s.pos, ...p } })),
      resetPositions: () => set({ pos: {} }),
      setEditing: (editing) => set({ editing }),
    }),
    {
      name: "nook-widgets",
      version: 3,
      migrate: (old, v) => {
        const o = { ...(old as Partial<WidgetState>) };
        // v2: free positions became grid cells
        if (v < 2) o.pos = {};
        // v3: widgets moved from 氛圍 (now the pure scene) to the 時鐘 home screen
        if (v < 3 && o.show) {
          o.show = Object.fromEntries(Object.entries(o.show).map(([k, x]) => [k, (x as string) === "ambient" ? "home" : x])) as WidgetState["show"];
          o.pos = {};
        }
        return o as WidgetState;
      },
      partialize: (s) => ({ show: s.show, size: s.size, opts: s.opts, order: s.order, pos: s.pos }),
      // widgets added later start with their default
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<WidgetState>;
        return { ...current, ...p, editing: false, show: { ...DEFAULT_SHOW, ...(p.show ?? {}) }, size: p.size ?? {}, opts: p.opts ?? {}, order: p.order ?? [], pos: p.pos ?? {} };
      },
    },
  ),
);

/** The home stack's widgets, in order (anything not ordered yet follows, in catalogue order). */
export function stackOrder(ids: WidgetId[], order: WidgetId[]) {
  return [...order.filter((x) => ids.includes(x)), ...ids.filter((x) => !order.includes(x))];
}

/** Is the widget on screen in this mode? */
export const widgetVisible = (show: WidgetShow, mode: string) => show === "always" || (show === "home" && mode === "home");
