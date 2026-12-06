"use client";

import { useEffect } from "react";
import { defaultLocation } from "../../engines/bridge/derive";
import { useBridge } from "../../engines/bridge/store";
import type { WeatherSnapshot } from "../../engines/bridge/types";

const REFRESH_MS = 10 * 60_000;

/** Mount once in the shell: keeps `useBridge.weather` fresh for the current location. */
export function useWeatherSync(): void {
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
        });
        resolve(true);
      },
      () => resolve(false),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  });
}
