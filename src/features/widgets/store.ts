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
/** off · only in 氛圍 mode · always on screen (every mode) */
export type WidgetShow = "off" | "ambient" | "always";
/** small 1×1 · medium 2×1 · large 2×2 (iOS / macOS widget families) */
export type SizeKey = "s" | "m" | "l";
/** a grid cell (see grid.ts) */
export type WidgetPos = Cell;

export const WIDGET_IDS: WidgetId[] = ["clock", "today", "task", "exam", "notes", "weather", "music", "sounds", "countdown", "alarm", "week", "calendar", "quote", "together"];

export const DEFAULT_SHOW: Record<WidgetId, WidgetShow> = {
  clock: "ambient",
  today: "ambient",
  task: "ambient",
  exam: "off",
  notes: "off",
  weather: "off",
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
      pos: {},
      editing: false,
      setShow: (id, v) => set((s) => ({ show: { ...s.show, [id]: v } })),
      setSize: (id, v) => set((s) => ({ size: { ...s.size, [id]: v } })),
      setOpt: (id, key, value) => set((s) => ({ opts: { ...s.opts, [id]: { ...s.opts[id], [key]: value } } })),
      place: (id, p) => set((s) => ({ pos: { ...s.pos, [id]: p } })),
      placeAll: (p) => set((s) => ({ pos: { ...s.pos, ...p } })),
      resetPositions: () => set({ pos: {} }),
      setEditing: (editing) => set({ editing }),
    }),
    {
      name: "nook-widgets",
      version: 2,
      // v2: free positions became grid cells
      migrate: (old, v) => {
        const o = { ...(old as Partial<WidgetState>) };
        if (v < 2) o.pos = {};
        return o as WidgetState;
      },
      partialize: (s) => ({ show: s.show, size: s.size, opts: s.opts, pos: s.pos }),
      // widgets added later start with their default
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<WidgetState>;
        return { ...current, ...p, editing: false, show: { ...DEFAULT_SHOW, ...(p.show ?? {}) }, size: p.size ?? {}, opts: p.opts ?? {}, pos: p.pos ?? {} };
      },
    },
  ),
);

/** Is the widget on screen in this mode? */
export const widgetVisible = (show: WidgetShow, mode: string) => show === "always" || (show === "ambient" && mode === "ambient");
