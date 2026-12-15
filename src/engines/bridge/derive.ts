import * as SunCalc from "suncalc";
import type { BridgeState } from "./store";
import type { PresenceLight, SceneParams, SkyState } from "./types";

/**
 * A place the sun and the weather come from before anyone sets one. `city` is an id in the widgets catalogue
 * (`cities.<id>`, translated where it is shown); a time zone with no city keeps its own name in `zone`.
 */
export type DefaultPlace = { lat: number; lon: number; city: string | null; zone: string };

/** When even the time zone can't be read: the prime meridian, so the clock and the sun still agree on UTC. */
const NOWHERE: DefaultPlace = { lat: 30, lon: 0, city: null, zone: "UTC" };

/** A city for common time zones, so sunrise and sunset are roughly right before anyone sets a place. */
const ZONES: Record<string, { lat: number; lon: number; city: string }> = {
  "Asia/Taipei": { lat: 25.03, lon: 121.56, city: "taipei" },
  "Asia/Tokyo": { lat: 35.68, lon: 139.69, city: "tokyo" },
  "Asia/Seoul": { lat: 37.57, lon: 126.98, city: "seoul" },
  "Asia/Shanghai": { lat: 31.23, lon: 121.47, city: "shanghai" },
  "Asia/Hong_Kong": { lat: 22.32, lon: 114.17, city: "hongkong" },
  "Asia/Macau": { lat: 22.2, lon: 113.54, city: "macau" },
  "Asia/Singapore": { lat: 1.35, lon: 103.82, city: "singapore" },
  "Asia/Kuala_Lumpur": { lat: 3.14, lon: 101.69, city: "kualalumpur" },
  "Asia/Bangkok": { lat: 13.76, lon: 100.5, city: "bangkok" },
  "Asia/Manila": { lat: 14.6, lon: 120.98, city: "manila" },
  "Asia/Kolkata": { lat: 28.61, lon: 77.21, city: "delhi" },
  "Europe/London": { lat: 51.51, lon: -0.13, city: "london" },
  "Europe/Paris": { lat: 48.86, lon: 2.35, city: "paris" },
  "Europe/Berlin": { lat: 52.52, lon: 13.4, city: "berlin" },
  "America/New_York": { lat: 40.71, lon: -74.01, city: "newyork" },
  "America/Chicago": { lat: 41.88, lon: -87.63, city: "chicago" },
  "America/Denver": { lat: 39.74, lon: -104.99, city: "denver" },
  "America/Los_Angeles": { lat: 34.05, lon: -118.24, city: "losangeles" },
  "America/Vancouver": { lat: 49.28, lon: -123.12, city: "vancouver" },
  "America/Toronto": { lat: 43.65, lon: -79.38, city: "toronto" },
  "Australia/Sydney": { lat: -33.87, lon: 151.21, city: "sydney" },
  "Australia/Melbourne": { lat: -37.81, lon: 144.96, city: "melbourne" },
  "Pacific/Auckland": { lat: -36.85, lon: 174.76, city: "auckland" },
};

/**
 * Where to take the sun from when the user hasn't set a place: a city for their time zone, else a point on
 * their time zone's meridian (UTC included), so noon on their clock is about noon for the sun.
 */
export function defaultLocation(): DefaultPlace {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && ZONES[tz]) return { ...ZONES[tz], zone: "" };
    const offsetH = -new Date().getTimezoneOffset() / 60;
    if (!Number.isFinite(offsetH)) return NOWHERE;
    const utc = !tz || tz === "UTC" || tz.startsWith("Etc/");
    return { lat: 30, lon: offsetH * 15, city: null, zone: utc ? "UTC" : tz.split("/").pop()!.replace(/_/g, " ") };
  } catch {
    return NOWHERE;
  }
}

export function skyAt(time: number, lat: number, lon: number): SkyState {
  const d = new Date(time);
  const sun = SunCalc.getPosition(d, lat, lon);
  const moon = SunCalc.getMoonPosition(d, lat, lon);
  const illum = SunCalc.getMoonIllumination(d);
  // suncalc ≥2.1 returns degrees with azimuth measured from north; normalise to
  // radians with azimuth from south (westward +), the convention SkyState uses.
  const R = Math.PI / 180;
  const fromSouth = (azDeg: number) => (((azDeg - 180 + 540) % 360) - 180) * R;
  return {
    sunAltitude: sun.altitude * R,
    sunAzimuth: fromSouth(sun.azimuth),
    moonAltitude: moon.altitude * R,
    moonAzimuth: fromSouth(moon.azimuth),
    moonPhase: illum.phase,
    moonIllumination: illum.fraction,
  };
}

/** Effective clock: real time (+ demo offset), or a locked hour of today. */
export function effectiveTime(s: Pick<BridgeState, "syncMode" | "locked" | "timeOffsetMs">, now = Date.now()) {
  if (s.syncMode === "locked") {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime() + s.locked.hour * 3_600_000 + s.timeOffsetMs;
  }
  return now + s.timeOffsetMs;
}

/**
 * Visual weather = outside weather (live) or locked conditions, then the rain
 * sound slider can only *add* rain: turning rain up makes it rain harder on screen.
 */
export function effectiveWeather(s: BridgeState) {
  const src =
    s.syncMode === "locked"
      ? { precip: s.locked.precip, cloud: s.locked.cloud, fog: 0.1, wind: 0.3 }
      : s.weather
        ? { precip: s.weather.precip, cloud: s.weather.cloud, fog: s.weather.fog, wind: s.weather.wind }
        : { precip: { kind: "none" as const, intensity: 0 }, cloud: 0.3, fog: 0.05, wind: 0.2 };

  const isSnow = src.precip.kind === "snow";
  const outsideRain = isSnow ? 0 : src.precip.intensity;
  // the picture follows the chosen soundscape even while muted
  const soundRain = s.mix.rain ?? 0;
  const rain = Math.max(outsideRain, soundRain * 0.9);
  return {
    cloud: Math.max(src.cloud, rain * 0.8),
    fog: Math.min(1, src.fog + rain * 0.15),
    wind: src.wind,
    rain,
    snow: isSnow ? src.precip.intensity : 0,
  };
}

export function deriveSceneParams(s: BridgeState, opts: { now?: number; pointer?: { x: number; y: number }; presence?: PresenceLight[]; quality: SceneParams["quality"] }): SceneParams {
  const time = effectiveTime(s, opts.now);
  const loc = s.location ?? defaultLocation();
  return {
    time,
    sky: skyAt(time, loc.lat, loc.lon),
    weather: effectiveWeather(s),
    lampOn: s.lampOn,
    pointer: opts.pointer ?? { x: 0.5, y: 0.5 },
    presence: opts.presence ?? [],
    quality: opts.quality,
    style: s.style,
  };
}

/** 0 = deep night, 1 = full day — smooth, from sun altitude (radians). */
export function daylight(sunAltitude: number) {
  const deg = (sunAltitude * 180) / Math.PI;
  // civil twilight -6°..+6° maps to 0..1
  return Math.min(1, Math.max(0, (deg + 6) / 12));
}
