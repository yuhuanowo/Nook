import { createTranslator } from "next-intl";
import type { Lang } from "./lang";
import { MESSAGES } from "./messages";

type Values = Record<string, string | number>;

/** Is `key` (relative to the `api` namespace, e.g. "calendar.googleNotLinked") in this language's catalogue? */
export function hasKey(lang: Lang, key: string): boolean {
  let node: unknown = (MESSAGES[lang] as Record<string, unknown>).api;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object") return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string";
}

/** One message from the `api` catalogue, outside a request (no cookie needed). */
export function apiMessage(lang: Lang, key: string, values?: Values): string {
  const t = createTranslator({ locale: lang, messages: MESSAGES[lang], namespace: "api", onError: () => {} });
  return (t as unknown as (k: string, v?: Values) => string)(key, values);
}

/**
 * The text of an error for a language. Lib code throws keyed errors (an object with `key` and optional `values`,
 * the key being a path in the `api` catalogue). Anything else keeps its own message; an empty one gets `fallbackKey`.
 * Works outside a request too (background sync), so it reads the catalogue directly rather than the cookie.
 */
export function errorText(lang: Lang, e: unknown, fallbackKey = "calendar.syncFailed"): string {
  const err = e as { key?: unknown; values?: Values; message?: unknown } | null;
  if (err && typeof err.key === "string" && hasKey(lang, err.key)) return apiMessage(lang, err.key, err.values);
  if (typeof err?.message === "string" && err.message) return err.message;
  return apiMessage(lang, fallbackKey);
}
