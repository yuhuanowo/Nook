import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";

/**
 * A scene's own text (picture names, hotspot labels, backdrop names, the license line) from the `scene`
 * catalogue. The keys are data ids, so the lookup is by string. It runs when the text is read, so it
 * follows the room's language.
 */
export function sceneText(key: string, values?: Record<string, string | number>): string {
  return (tr("scene") as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
}

/** false on the server and on the first client render, true after mount: translated text waits for it, so the server's HTML never disagrees with the client's */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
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
