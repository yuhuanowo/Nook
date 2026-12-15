"use client";

import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
};

export function toggleFullscreen() {
  try {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  } catch {
    /* iOS Safari has no element fullscreen */
  }
}

export function useFullscreen() {
  const active = useSyncExternalStore(
    subscribe,
    () => !!document.fullscreenElement,
    () => false,
  );
  const supported = useSyncExternalStore(
    subscribe,
    () => !!document.fullscreenEnabled,
    () => false,
  );
  return { supported, active, toggle: toggleFullscreen };
}
