"use client";

import { setRestDaysPerWeek, setStudyDayStart } from "@/lib/db/types";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { YUNUI_PALETTES, type YunUIPalette } from "@yuhuanowo/yunui/theme";
import { guessLang, type Lang } from "@/i18n/lang";

/** 時鐘 · 專注 · 氛圍 · 主畫面 (a desktop of widgets) */
export type Mode = "home" | "focus" | "ambient" | "desk";
export type Panel = "scenes" | "together" | "companion" | "tasks" | "library" | "sounds" | "music";
export type SettingsTab = "scene" | "clock" | "look" | "alarms" | "timer" | "stats" | "account" | "about";
/** how the floating music player sits in the corner: pill · card · bar · disc */
export type PlayerStyle = "pill" | "card" | "bar" | "disc";
export type ClockFont = "pixel" | "sono" | "geist" | "courier" | "wenkai";
export type ClockStyle = "classic" | "focused" | "stacked" | "analog" | "orbit" | "dial";
/** what marks each round on the focus page: dots, flames, leaves, stars or hearts */
export type Tally = "dot" | "flame" | "leaf" | "star" | "heart";
/** Every YunUI palette can be the accent (the clock's hours and the brand colour). */
export const ACCENTS: readonly YunUIPalette[] = YUNUI_PALETTES;
export type Accent = YunUIPalette;
/** the first-visit accent is one of the livelier ones */
const STARTERS: Accent[] = ["violet", "orange", "rose", "amber", "teal", "blue", "lime", "pink"];

/** Persisted room preferences. */
interface PrefsState {
  mode: Mode;
  clockFont: ClockFont;
  clockStyle: ClockStyle;
  accent: Accent;
  /** YunUI neutral palette for surfaces (null = YunUI's default gray) */
  neutral: Accent | null;
  /** over a scene the clock takes the scene's own light (candle, petal…) instead of the accent; picking a colour turns this off */
  sceneAccent: boolean;
  /** the colon blinks with the seconds */
  blink: boolean;
  hour12: boolean;
  showGreeting: boolean;
  showQuote: boolean;
  confetti: boolean;
  /** the user wants sound; browsers still need a gesture before it can start */
  sound: boolean;
  /** shown to others in study rooms */
  name: string;
  /** correct the device clock against the server */
  netTime: boolean;
  /** keep the clock at full strength in the screensaver (no dimming) */
  highContrast: boolean;
  playerStyle: PlayerStyle;
  /** the focus page's round markers */
  tally: Tally;
  /** your own line above the clock ("" = the automatic greeting for the time of day) */
  greetingText: string;
  /** the language of the room (and of what the companion starts on its own); a fresh device guesses from the browser */
  lang: Lang;
  /** minutes a day you mean to study: the today ring, the focus page, the stats and the goal-reached moment read it */
  dailyGoalMin: number;
  /** a running stopwatch asks "still studying?" after this many minutes with no input (0 = never) */
  stillThereMin: number;
  /** remind me at this hour ("HH:MM") if today's goal isn't reached yet; null = never */
  studyReminderAt: string | null;
  /** days a week without study that don't break the streak */
  restDaysPerWeek: number;
  /** pause a focus when the page has been left this many seconds (0 = never) */
  awayPauseSec: number;
  /** 專注鎖定 on an Apple device: the person's own 捷徑 (Shortcuts) to run with "on" / "off", e.g. to turn a Focus mode on */
  focusShortcut: string | null;
  /** in a study room, show what I'm studying (the subject) on my card */
  shareSubject: boolean;
  /** the hour the study day turns over (0–8): studying until 01:30 counts on the evening it began (see studyDay) */
  dayStartHour: number;
  set: (p: Partial<Omit<PrefsState, "set">>) => void;
}

const FIRST_LANG = guessLang();

export const useRoomPrefs = create<PrefsState>()(
  persist(
    (set) => ({
      mode: "home",
      clockFont: "geist",
      clockStyle: "classic",
      accent: STARTERS[Math.floor(Math.random() * STARTERS.length)],
      neutral: null,
      sceneAccent: false,
      blink: true,
      hour12: false,
      showGreeting: false,
      showQuote: false,
      confetti: true,
      sound: true,
      name: `${FIRST_LANG === "en" ? "Student " : "同學"}${Math.floor(100 + Math.random() * 900)}`, // i18n: keep (a default name, picked once)
      netTime: false,
      highContrast: false,
      playerStyle: "pill",
      tally: "dot",
      greetingText: "",
      lang: FIRST_LANG,
      dailyGoalMin: 120,
      stillThereMin: 120,
      shareSubject: true,
      awayPauseSec: 0,
      focusShortcut: null,
      restDaysPerWeek: 0,
      studyReminderAt: null,
      dayStartHour: 4,
      set: (p) => set(p),
    }),
    {
      name: "nook-room",
      version: 7,
      // v3: the clock became the main character (styles, accent, mono faces);
      // the old display faces are gone and the greeting/quote start off.
      migrate: (old, v) => {
        const o = { ...(old as Partial<PrefsState>) };
        if (v < 3) {
          if (!["pixel", "sono", "geist", "courier", "wenkai"].includes(o.clockFont as string)) o.clockFont = "pixel";
          o.showGreeting = false;
          o.showQuote = false;
        }
        // v4: the pixel face became the default
        if (v < 4 && (o.clockFont === "sono" || !o.clockFont)) o.clockFont = "pixel";
        // v5: pixel was too hard to read as a default; Geist (YunUI's face) is back
        if (v < 5 && o.clockFont === "pixel") o.clockFont = "geist";
        // v6: the night red screen is gone
        if (v < 6) delete (o as { nightRed?: boolean }).nightRed;
        // v7: the room speaks English too; a room from before stays in Chinese
        if (v < 7) o.lang = "zh-TW";
        return o as PrefsState;
      },
    },
  ),
);

// the study day follows the setting: from the saved value once it loads, and on every change after
setStudyDayStart(useRoomPrefs.getState().dayStartHour);
setRestDaysPerWeek(useRoomPrefs.getState().restDaysPerWeek);
useRoomPrefs.subscribe((s, prev) => {
  if (s.dayStartHour !== prev.dayStartHour) setStudyDayStart(s.dayStartHour);
  if (s.restDaysPerWeek !== prev.restDaysPerWeek) setRestDaysPerWeek(s.restDaysPerWeek);
});

/** Transient UI state. Only one surface is open at a time. */
interface UiState {
  panel: Panel | null;
  settings: boolean;
  /** which settings section to show when it opens */
  settingsTab: SettingsTab;
  palette: boolean;
  /** the "?" shortcut overview */
  shortcuts: boolean;
  idle: boolean;
  /** bumps on every focus completion so the pill / confetti replay */
  celebrate: { n: number; minutes: number; long: boolean; taskId?: string } | null;
  /** the focus session that just ended, so the pill can attach a note to it */
  lastFocusSessionId: string | null;
  /** the sign-in panel */
  login: boolean;
  openPanel: (p: Panel | null) => void;
  togglePanel: (p: Panel) => void;
  setSettings: (v: boolean, tab?: SettingsTab) => void;
  setPalette: (v: boolean) => void;
  setIdle: (v: boolean) => void;
  fireCelebrate: (minutes: number, long: boolean, taskId?: string) => void;
}

export const useRoomUi = create<UiState>()((set, get) => ({
  panel: null,
  settings: false,
  settingsTab: "scene",
  palette: false,
  shortcuts: false,
  idle: false,
  celebrate: null,
  lastFocusSessionId: null,
  login: false,
  openPanel: (panel) => set({ panel, settings: false, palette: false }),
  togglePanel: (p) => set({ panel: get().panel === p ? null : p, settings: false, palette: false }),
  setSettings: (settings, tab) => set({ settings, panel: null, palette: false, ...(tab ? { settingsTab: tab } : {}) }),
  // opening ⌘K closes the rest; closing it must not (a command may have just opened settings)
  setPalette: (palette) => set(palette ? { palette, panel: null, settings: false } : { palette }),
  setIdle: (idle) => set({ idle }),
  fireCelebrate: (minutes, long, taskId) => set({ celebrate: { n: (get().celebrate?.n ?? 0) + 1, minutes, long, taskId } }),
}));

/** Open the sign-in dialog (a flag here, so callers need not load the dialog's code to ask for it). */
export const openLogin = () => useRoomUi.setState({ login: true, settings: false, panel: null, palette: false });
