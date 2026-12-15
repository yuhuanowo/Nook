import { SERVER_MESSAGES } from "@/i18n/catalog-server";
import type { Lang } from "./lang";
import type { Messages } from "./messages";

/**
 * The catalogues the client code reads (Providers, tr()). On the server and in tests both are there from the start;
 * in the browser a catalogue is its own chunk, fetched for the language the room is in (and for the other one only
 * when the language is switched), instead of both riding along in the first load.
 */
const loaded: Partial<Record<Lang, Messages>> = { ...SERVER_MESSAGES };
const pending: Partial<Record<Lang, Promise<Messages>>> = {};

export const isLoaded = (lang: Lang) => !!loaded[lang];

/** The catalogue for `lang`; before it has loaded, whichever one is (never undefined, so a stray call can't throw). */
export const getMessages = (lang: Lang): Messages => loaded[lang] ?? loaded["zh-TW"] ?? loaded.en ?? ({} as Messages);

export function loadMessages(lang: Lang): Promise<Messages> {
  const have = loaded[lang];
  if (have) return Promise.resolve(have);
  return (pending[lang] ??= (lang === "en" ? import("../../messages/en.json") : import("../../messages/zh-TW.json")).then((m) => (loaded[lang] = m.default as unknown as Messages)));
}

/** Start fetching a language so switching to it is instant. */
export const preloadMessages = (lang: Lang) => void loadMessages(lang).catch(() => {});
