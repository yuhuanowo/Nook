import { tr } from "@/i18n/translator";

/**
 * A scene's own text (picture names, hotspot labels, backdrop names, the license line) from the `scene`
 * catalogue. The keys are data ids, so the lookup is by string. It runs when the text is read, so it
 * follows the room's language.
 */
export function sceneText(key: string, values?: Record<string, string | number>): string {
  return (tr("scene") as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
}
