import * as SunCalc from "suncalc";
import type { BridgeState } from "./store";
import type { PresenceLight, SceneParams, SkyState } from "./types";

/** Default location when the user hasn't shared one: Zhongli, Taoyuan (YZU). */
export const DEFAULT_LOCATION = { lat: 24.97, lon: 121.26, name: "中壢" };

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

export function deriveSceneParams(
  s: BridgeState,
  opts: { now?: number; pointer?: { x: number; y: number }; presence?: PresenceLight[]; quality: SceneParams["quality"] },
): SceneParams {
  const time = effectiveTime(s, opts.now);
  const loc = s.location ?? DEFAULT_LOCATION;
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
