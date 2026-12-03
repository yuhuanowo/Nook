"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Mode = "home" | "focus" | "ambient";
export type Panel = "scenes" | "together" | "companion" | "tasks" | "sounds" | "music";
export type SettingsTab = "scene" | "clock" | "timer" | "stats" | "account" | "about";
export type ClockFont = "geist" | "figtree" | "quicksand" | "sora";

/** Persisted room preferences. */
interface PrefsState {
  mode: Mode;
  clockFont: ClockFont;
  hour12: boolean;
  showGreeting: boolean;
  showQuote: boolean;
  confetti: boolean;
  /** the user wants sound; browsers still need a gesture before it can start */
  sound: boolean;
  /** shown to others in study rooms */
  name: string;
  set: (p: Partial<Omit<PrefsState, "set">>) => void;
}

export const useRoomPrefs = create<PrefsState>()(
  persist(
    (set) => ({
      mode: "home",
      clockFont: "geist",
      hour12: false,
      showGreeting: true,
      showQuote: true,
      confetti: true,
      sound: true,
      name: `同學${Math.floor(100 + Math.random() * 900)}`,
      set: (p) => set(p),
    }),
    {
      name: "nook-room",
      version: 2,
      // v2: Geist (YunUI's face) became the default clock font
      migrate: (old, v) => {
        const o = old as Partial<PrefsState>;
        return (v < 2 && o.clockFont === "figtree" ? { ...o, clockFont: "geist" } : o) as PrefsState;
      },
    },
  ),
);

/** Transient UI state. Only one surface is open at a time. */
interface UiState {
  panel: Panel | null;
  settings: boolean;
  /** which settings section to show when it opens */
  settingsTab: SettingsTab;
  palette: boolean;
  idle: boolean;
  /** bumps on every focus completion so the pill / confetti replay */
  celebrate: { n: number; minutes: number; long: boolean } | null;
  /** the focus session that just ended, so the pill can attach a note to it */
  lastFocusSessionId: string | null;
  openPanel: (p: Panel | null) => void;
  togglePanel: (p: Panel) => void;
  setSettings: (v: boolean, tab?: SettingsTab) => void;
  setPalette: (v: boolean) => void;
  setIdle: (v: boolean) => void;
  fireCelebrate: (minutes: number, long: boolean) => void;
}

export const useRoomUi = create<UiState>()((set, get) => ({
  panel: null,
  settings: false,
  settingsTab: "scene",
  palette: false,
  idle: false,
  celebrate: null,
  lastFocusSessionId: null,
  openPanel: (panel) => set({ panel, settings: false, palette: false }),
  togglePanel: (p) => set({ panel: get().panel === p ? null : p, settings: false, palette: false }),
  setSettings: (settings, tab) => set({ settings, panel: null, palette: false, ...(tab ? { settingsTab: tab } : {}) }),
  setPalette: (palette) => set({ palette, panel: null, settings: false }),
  setIdle: (idle) => set({ idle }),
  fireCelebrate: (minutes, long) => set({ celebrate: { n: (get().celebrate?.n ?? 0) + 1, minutes, long } }),
}));
