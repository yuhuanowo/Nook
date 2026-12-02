"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type LayoutMode = "free" | "dock";
export type ClockStyle = "classic" | "minimal" | "mono";

/** Persisted shell preferences. */
interface PrefsState {
  layout: LayoutMode;
  clockStyle: ClockStyle;
  hour12: boolean;
  showSeconds: boolean;
  showDate: boolean;
  set: (p: Partial<Omit<PrefsState, "set">>) => void;
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      layout: "free",
      clockStyle: "classic",
      hour12: false,
      showSeconds: false,
      showDate: true,
      set: (p) => set(p),
    }),
    { name: "nook-shell-prefs", version: 1 },
  ),
);

/** Transient UI state (never persisted). */
interface UiState {
  paletteOpen: boolean;
  helpOpen: boolean;
  /** screensaver active */
  idle: boolean;
  setPalette: (v: boolean) => void;
  setHelp: (v: boolean) => void;
  setIdle: (v: boolean) => void;
}

export const useUi = create<UiState>()((set) => ({
  paletteOpen: false,
  helpOpen: false,
  idle: false,
  setPalette: (paletteOpen) => set({ paletteOpen }),
  setHelp: (helpOpen) => set({ helpOpen }),
  setIdle: (idle) => set({ idle }),
}));
