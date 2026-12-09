"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type WidgetId = "clock" | "today" | "task" | "exam" | "notes";
/** off · only in 氛圍 mode · always on screen (every mode) */
export type WidgetShow = "off" | "ambient" | "always";
export interface WidgetPos {
  /** top-left corner as a fraction of the viewport, so it survives a resize */
  x: number;
  y: number;
}

export const WIDGET_IDS: WidgetId[] = ["clock", "today", "task", "exam", "notes"];

export const DEFAULT_SHOW: Record<WidgetId, WidgetShow> = {
  clock: "ambient",
  today: "ambient",
  task: "ambient",
  exam: "off",
  notes: "off",
};

interface WidgetState {
  show: Record<WidgetId, WidgetShow>;
  /** null = not placed yet: it sits in the stack in the top-right corner */
  pos: Partial<Record<WidgetId, WidgetPos | null>>;
  setShow: (id: WidgetId, v: WidgetShow) => void;
  place: (id: WidgetId, p: WidgetPos | null) => void;
  resetPositions: () => void;
}

export const useWidgets = create<WidgetState>()(
  persist(
    (set) => ({
      show: DEFAULT_SHOW,
      pos: {},
      setShow: (id, v) => set((s) => ({ show: { ...s.show, [id]: v } })),
      place: (id, p) => set((s) => ({ pos: { ...s.pos, [id]: p } })),
      resetPositions: () => set({ pos: {} }),
    }),
    {
      name: "nook-widgets",
      version: 1,
      migrate: (old) => old as WidgetState,
      // widgets added later start with their default
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<WidgetState>;
        return { ...current, ...p, show: { ...DEFAULT_SHOW, ...(p.show ?? {}) }, pos: p.pos ?? {} };
      },
    },
  ),
);

/** Is the widget on screen in this mode? */
export const widgetVisible = (show: WidgetShow, mode: string) => show === "always" || (show === "ambient" && mode === "ambient");
