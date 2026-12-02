"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { usePrefs } from "../store";
import { getWidget, listWidgets } from "./registry";

interface Pos {
  x: number;
  y: number;
}

interface WidgetsState {
  /** explicit open/closed per id; missing = registry defaultOpen */
  open: Record<string, boolean>;
  collapsed: Record<string, boolean>;
  /** dragged positions (top-left px). Missing = registry defaultPos */
  pos: Record<string, Pos>;
  z: Record<string, number>;
  zTop: number;
  /** dock layout: which widget's sheet is open (transient) */
  dockActive: string | null;

  isOpen: (id: string) => boolean;
  setOpen: (id: string, v: boolean) => void;
  toggleCollapsed: (id: string) => void;
  setPos: (id: string, p: Pos) => void;
  resetPos: (id: string) => void;
  focus: (id: string) => void;
  setDockActive: (id: string | null) => void;
}

export const useWidgets = create<WidgetsState>()(
  persist(
    (set, get) => ({
      open: {},
      collapsed: {},
      pos: {},
      z: {},
      zTop: 10,
      dockActive: null,

      isOpen: (id) => get().open[id] ?? getWidget(id)?.defaultOpen ?? false,
      setOpen: (id, v) => set((s) => ({ open: { ...s.open, [id]: v } })),
      toggleCollapsed: (id) => set((s) => ({ collapsed: { ...s.collapsed, [id]: !s.collapsed[id] } })),
      setPos: (id, p) => set((s) => ({ pos: { ...s.pos, [id]: p } })),
      resetPos: (id) =>
        set((s) => {
          const { [id]: _drop, ...pos } = s.pos;
          return { pos };
        }),
      focus: (id) =>
        set((s) => (s.z[id] === s.zTop ? s : { zTop: s.zTop + 1, z: { ...s.z, [id]: s.zTop + 1 } })),
      setDockActive: (dockActive) => set({ dockActive }),
    }),
    {
      name: "nook-widgets",
      version: 1,
      partialize: ({ open, collapsed, pos, z, zTop }) => ({ open, collapsed, pos, z, zTop }),
    },
  ),
);

/** Phones are forced into dock; the viewport check lives in the layer, this mirrors it for commands. */
function isPhone() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
}

export const effectiveLayout = () => (isPhone() ? "dock" : usePrefs.getState().layout);

/** Open a widget (free: show + raise; dock: open its sheet). */
export function openWidget(id: string) {
  const w = useWidgets.getState();
  if (effectiveLayout() === "dock") w.setDockActive(id);
  else {
    w.setOpen(id, true);
    w.focus(id);
  }
}

/** Toggle by hotkey/command. */
export function toggleWidget(id: string) {
  const w = useWidgets.getState();
  if (effectiveLayout() === "dock") w.setDockActive(w.dockActive === id ? null : id);
  else if (w.isOpen(id)) w.setOpen(id, false);
  else openWidget(id);
}

export const widgetIds = () => listWidgets().map((w) => w.id);
