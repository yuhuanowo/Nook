"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { BridgeEvent, LockedConditions, Mix, SoundId, SyncMode, WeatherSnapshot } from "./types";
import type { ChimeVoice } from "../audio/chime";
import { migrateSceneId } from "../scene/gradient/presets";

/**
 * The single source of truth that couples sound and picture.
 * - UI writes intent here (mix sliders, scene choice, sync mode).
 * - Weather provider writes `weather`.
 * - Audio engine subscribes to `mix`, `masterVolume`, `soundOn`, `windowOpen`.
 * - Scene engines read `skyAt()` and `effectiveWeather()` (see ./derive.ts) every frame.
 */
export interface BridgeState {
  sceneId: string;
  /** generated backdrops move (off: one still frame; reduced motion is always still) */
  sceneMotion: boolean;
  /** each page (時鐘、專注、氛圍、主畫面) keeps its own scene */
  scenePerPage: boolean;
  /** the scene each page last had, when scenePerPage */
  pageScenes: Record<string, string>;
  /** a different scene every time the room opens */
  sceneShuffle: boolean;
  /** how the end of a session sounds */
  chimeVoice: ChimeVoice;
  style: "illustrated" | "pixel";
  quality: "auto" | "low" | "medium" | "high";

  syncMode: SyncMode;
  locked: LockedConditions;
  /** demo/time-scrub offset in ms added to real time (presentation mode) */
  timeOffsetMs: number;
  /** follow real rain: auto-blend rain sound when it rains outside */
  followWeatherSound: boolean;

  /** where "real weather" is; source: found by the browser (gps) or a city you picked (search) */
  location: { lat: number; lon: number; name?: string; source?: "gps" | "search" } | null;
  weather: WeatherSnapshot | null;

  mix: Mix;
  masterVolume: number; // 0..1
  soundOn: boolean;
  /** window/door open = full outdoor sound; closed = muffled lowpass */
  windowOpen: boolean;
  lampOn: boolean;

  setScene: (id: string) => void;
  setScenePrefs: (p: Partial<Pick<BridgeState, "sceneMotion" | "scenePerPage" | "pageScenes" | "sceneShuffle" | "chimeVoice">>) => void;
  setStyle: (s: BridgeState["style"]) => void;
  setQuality: (q: BridgeState["quality"]) => void;
  setSyncMode: (m: SyncMode) => void;
  setLocked: (l: Partial<LockedConditions>) => void;
  setTimeOffset: (ms: number) => void;
  setFollowWeatherSound: (v: boolean) => void;
  setLocation: (l: BridgeState["location"]) => void;
  setWeather: (w: WeatherSnapshot | null) => void;
  setVolume: (id: SoundId, v: number) => void;
  setMix: (mix: Mix) => void;
  setMasterVolume: (v: number) => void;
  setSoundOn: (v: boolean) => void;
  toggleWindow: () => void;
  toggleLamp: () => void;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const useBridge = create<BridgeState>()(
  persist(
    (set) => ({
      sceneId: "rainy-window",
      sceneMotion: true,
      scenePerPage: false,
      pageScenes: {},
      sceneShuffle: false,
      chimeVoice: "bell",
      style: "illustrated",
      quality: "auto",
      syncMode: "live",
      locked: { hour: 21, precip: { kind: "rain", intensity: 0.6 }, cloud: 0.7 },
      timeOffsetMs: 0,
      followWeatherSound: true,
      location: null,
      weather: null,
      mix: { rain: 0.55, fire: 0.2 },
      masterVolume: 0.8,
      soundOn: false,
      windowOpen: false,
      lampOn: true,

      setScene: (sceneId) => set({ sceneId }),
      setScenePrefs: (p) => set(p),
      setStyle: (style) => set({ style }),
      setQuality: (quality) => set({ quality }),
      setSyncMode: (syncMode) => set({ syncMode }),
      setLocked: (l) => set((s) => ({ locked: { ...s.locked, ...l } })),
      setTimeOffset: (timeOffsetMs) => set({ timeOffsetMs }),
      setFollowWeatherSound: (followWeatherSound) => set({ followWeatherSound }),
      setLocation: (location) => set({ location }),
      setWeather: (weather) => set({ weather }),
      setVolume: (id, v) => set((s) => ({ mix: { ...s.mix, [id]: clamp01(v) } })),
      setMix: (mix) => set({ mix }),
      setMasterVolume: (v) => set({ masterVolume: clamp01(v) }),
      setSoundOn: (soundOn) => set({ soundOn }),
      toggleWindow: () => set((s) => ({ windowOpen: !s.windowOpen })),
      toggleLamp: () => set((s) => ({ lampOn: !s.lampOn })),
    }),
    {
      name: "nook-bridge",
      version: 1,
      // older saves (no version yet) keep what still fits; missing fields come from the defaults
      migrate: (old) => old as never,
      // never persist transient data; the last weather is kept so the room opens with it
      // (rain, the widget) instead of clear skies first, unless it is more than 3 hours old
      partialize: ({ timeOffsetMs: _t, soundOn: _s, ...rest }) => rest,
      onRehydrateStorage: () => (state) => {
        if (state?.weather && Date.now() - state.weather.at > 3 * 3_600_000) state.setWeather(null);
        // a generated backdrop that was removed: the closest mood instead
        if (state && migrateSceneId(state.sceneId) !== state.sceneId) state.setScene(migrateSceneId(state.sceneId));
        if (state && Object.values(state.pageScenes ?? {}).some((id) => migrateSceneId(id) !== id))
          state.setScenePrefs({ pageScenes: Object.fromEntries(Object.entries(state.pageScenes).map(([k, id]) => [k, migrateSceneId(id)])) });
      },
    },
  ),
);

/* ---------- one-shot event bus (thunder, hotspot clicks, chimes) ---------- */

type Listener = (e: BridgeEvent) => void;
const listeners = new Set<Listener>();

export const bridgeEvents = {
  emit(e: BridgeEvent) {
    for (const l of listeners) l(e);
  },
  on(l: Listener) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
