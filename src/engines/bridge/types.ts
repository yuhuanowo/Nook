/**
 * Shared contracts between the scene, audio, music engines and the UI.
 * Everything that drives both sound and picture lives in the bridge store
 * (`./store.ts`) — engines read from it, never from each other.
 */

/** Ambient sound tracks synthesised by `src/engines/audio`. */
export const SOUND_IDS = [
  "rain",
  "thunder",
  "fire",
  "waves",
  "wind",
  "stream",
  "birds",
  "crickets",
  "cafe",
  "keyboard",
  "pages",
  "white",
  "pink",
  "brown",
] as const;
export type SoundId = (typeof SOUND_IDS)[number];

/** Per-track volume, 0..1. Missing = 0. */
export type Mix = Partial<Record<SoundId, number>>;

export type PrecipKind = "none" | "drizzle" | "rain" | "storm" | "snow";

/** Normalised weather, independent of provider. */
export interface WeatherSnapshot {
  /** WMO weather code (Open-Meteo convention); CWA is mapped onto it. */
  code: number;
  precip: { kind: PrecipKind; intensity: number }; // intensity 0..1
  cloud: number; // 0..1
  fog: number; // 0..1
  wind: number; // 0..1 (≈ 0..15 m/s)
  tempC: number;
  isDay: boolean;
  source: "cwa" | "open-meteo" | "manual";
  locationName?: string;
  lat: number;
  lon: number;
  /** epoch ms the observation refers to */
  at: number;
}

/** Celestial state derived from time + location (suncalc). Angles in radians. */
export interface SkyState {
  sunAltitude: number;
  sunAzimuth: number;
  moonAltitude: number;
  moonAzimuth: number;
  /** 0 = new, 0.5 = full, 1 = new */
  moonPhase: number;
  moonIllumination: number;
}

/** A friend / room member drawn into the scene at one of its presence anchors. */
export interface PresenceLight {
  userId: string;
  name: string;
  state: "focus" | "break" | "idle";
  /** cumulative focus hours, drives brightness tier */
  hours: number;
}

/** Everything a scene renderer needs for one frame. Pure data, postMessage-safe. */
export interface SceneParams {
  /** effective epoch ms (real time, locked time or demo-scrubbed time) */
  time: number;
  sky: SkyState;
  weather: {
    cloud: number;
    fog: number;
    wind: number;
    rain: number; // 0..1 visual rain amount (weather ∪ mix.rain)
    snow: number; // 0..1
  };
  lampOn: boolean;
  /** 0..1 parallax pointer offset, centred at 0.5 */
  pointer: { x: number; y: number };
  presence: PresenceLight[];
  quality: "low" | "medium" | "high";
  style: "illustrated" | "pixel";
}

export type SyncMode = "live" | "locked";

export interface LockedConditions {
  /** hour of day 0..24 to freeze the sky at */
  hour: number;
  precip: { kind: PrecipKind; intensity: number };
  cloud: number;
}

/** One-shot events that must hit picture and sound together. */
export type BridgeEvent =
  | { type: "thunder"; strength: number }
  | { type: "hotspot"; sceneId: string; hotspotId: string }
  | { type: "chime"; kind: "focus-end" | "break-end" | "alarm" };
