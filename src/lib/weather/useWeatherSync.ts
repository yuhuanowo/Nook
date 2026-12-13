"use client";

import { useEffect, useState } from "react";
import { defaultLocation } from "../../engines/bridge/derive";
import { useBridge } from "../../engines/bridge/store";
import type { WeatherSnapshot } from "../../engines/bridge/types";

const REFRESH_MS = 10 * 60_000;

/**
 * A position the browser found has no name: look it up (OpenStreetMap, via /api/geo/reverse) so the
 * weather says "桃園市平鎮區", not "你的位置". Older saves named "你的位置" are filled in too.
 */
function usePlaceName() {
  const location = useBridge((s) => s.location);
  // i18n: keep (the name older saves gave an unnamed position; it is stored data)
  const needs = !!location && location.source !== "search" && (!location.name || location.name === "你的位置");
  const lat = location?.lat;
  const lon = location?.lon;
  useEffect(() => {
    if (!needs || lat == null || lon == null) return;
    let alive = true;
    fetch(`/api/geo/reverse?lat=${lat}&lon=${lon}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ name: string | null }>) : null))
      .then((j) => {
        const cur = useBridge.getState().location;
        if (!alive || !j?.name || !cur || cur.lat !== lat || cur.lon !== lon) return;
        useBridge.getState().setLocation({ ...cur, name: j.name, source: cur.source ?? "gps" });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [needs, lat, lon]);
}

/** Mount once in the shell: keeps `useBridge.weather` fresh for the current location. */
export function useWeatherSync(): void {
  usePlaceName();
  const location = useBridge((s) => s.location);
  const lat = (location ?? defaultLocation()).lat;
  const lon = (location ?? defaultLocation()).lon;

  useEffect(() => {
    let alive = true;
    let lastOk = 0;
    let inflight: AbortController | null = null;

    async function load() {
      inflight?.abort();
      const ac = (inflight = new AbortController());
      try {
        const res = await fetch(`/api/weather?lat=${lat}&lon=${lon}`, {
          signal: ac.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as WeatherSnapshot | null;
        if (!alive || !data) return; // keep last known weather on failure
        lastOk = Date.now();
        useBridge.getState().setWeather(data);
      } catch {
        /* offline / aborted: keep previous snapshot */
      }
    }

    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastOk > REFRESH_MS) {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      inflight?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [lat, lon]);
}

/**
 * Ask the browser for the user's position and store it. Resolves to true on success.
 * No free reverse-geocoder is used; the weather snapshot's `locationName`
 * (CWA station county/town) is shown instead.
 */
export function requestBrowserLocation(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        useBridge.getState().setLocation({
          lat: Math.round(pos.coords.latitude * 1e4) / 1e4,
          lon: Math.round(pos.coords.longitude * 1e4) / 1e4,
          source: "gps",
        });
        resolve(true);
      },
      () => resolve(false),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  });
}

/**
 * Whether the browser lets Nook locate you: "granted", "prompt" (it will ask), "denied"
 * (asking again does nothing; only the site settings can change it) or "unknown"
 * (no Permissions API, e.g. older Safari). Follows changes made in the browser.
 */
export function useGeoPermission(): "granted" | "prompt" | "denied" | "unknown" {
  const [state, setState] = useState<"granted" | "prompt" | "denied" | "unknown">("unknown");
  useEffect(() => {
    let status: PermissionStatus | null = null;
    const on = () => status && setState(status.state);
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((s) => {
        status = s;
        on();
        s.addEventListener("change", on);
      })
      .catch(() => {});
    return () => status?.removeEventListener("change", on);
  }, []);
  return state;
}
