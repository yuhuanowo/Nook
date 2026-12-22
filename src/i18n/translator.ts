import { createTranslator } from "next-intl";
import { useRoomPrefs } from "@/features/room/store";
import { intlLocale } from "./lang";
import { getMessages } from "./catalog";
import type { Messages } from "./messages";

/** The room's language right now, for plain modules (toasts, canvas text) that have no React context. */
export const currentLang = () => useRoomPrefs.getState().lang;
export const currentLocale = () => intlLocale(currentLang());

/** next-intl's translator for one namespace, outside React: `tr("room")("hero.pause")`. Reads the language at call time. */
export function tr<N extends keyof Messages & string>(ns: N) {
  const lang = currentLang();
  return createTranslator({ locale: lang, messages: getMessages(lang), namespace: ns, onError: () => {} });
}
