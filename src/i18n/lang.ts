/** The two languages Nook speaks. zh-TW is the source of every string; en mirrors it key for key. */
export type Lang = "zh-TW" | "en";
export const LANGS: readonly Lang[] = ["zh-TW", "en"];
export const LANG_COOKIE = "nook-lang";

export const isLang = (v: unknown): v is Lang => v === "zh-TW" || v === "en";

/** A fresh device's first guess: Chinese if the browser asks for any Chinese, English otherwise. */
export function guessLang(accept?: string | readonly string[] | null): Lang {
  const list = typeof accept === "string" ? accept.split(",") : (accept ?? (typeof navigator !== "undefined" ? (navigator.languages ?? [navigator.language]) : []));
  const first = list.map((x) => x.trim().toLowerCase()).find(Boolean);
  // no hint at all: Chinese, as Nook always was; otherwise the first language the browser names decides
  if (!first) return "zh-TW";
  return first.startsWith("zh") ? "zh-TW" : "en";
}

/** <html lang> for a language */
export const htmlLang = (l: Lang) => (l === "en" ? "en" : "zh-Hant-TW");
/** BCP 47 tag for Intl */
export const intlLocale = (l: Lang) => (l === "en" ? "en-US" : "zh-TW");
