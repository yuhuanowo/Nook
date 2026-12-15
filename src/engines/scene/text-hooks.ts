"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

/* Client-only: kept apart from text.ts so server code (API routes) can import scene data without React hooks. */

const noop = () => () => {};

/** false on the server and on the first client render, true after mount: translated text waits for it, so the server's HTML never disagrees with the client's */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/** next-intl's translator for a namespace, but "" until mounted (the server doesn't know the room's language) */
export function useMountedTranslations(ns: "scene" | "mixer" | "widgets"): (key: string, values?: Record<string, string | number>) => string {
  const t = useTranslations(ns) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const mounted = useMounted();
  return (key, values) => (mounted ? t(key, values) : "");
}

/** the scene catalogue for a component, waiting for mount (see useMountedTranslations) */
export function useSceneText(): (key: string, values?: Record<string, string | number>) => string {
  return useMountedTranslations("scene");
}
