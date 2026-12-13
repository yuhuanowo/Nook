import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { isLang, LANG_COOKIE } from "./lang";
import { MESSAGES } from "./messages";

/**
 * next-intl without i18n routing: the language of a server render is the `nook-lang` cookie (the room mirrors its
 * setting there). Only server code that asks for it (getTranslations in a route or in a component under <Suspense>)
 * reads the cookie; the root layout never does, so the static shell stays static.
 */
export default getRequestConfig(async () => {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  const locale = isLang(v) ? v : "zh-TW";
  return { locale, messages: MESSAGES[locale] };
});
