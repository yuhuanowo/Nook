"use client";

import { useEffect } from "react";
import { NextIntlClientProvider, useLocale, useTranslations, type IntlError } from "next-intl";
import { YunUIProvider, type YunUIAdapters } from "@yuhuanowo/yunui/adapters";
import { useRoomPrefs } from "@/features/room/store";
import { htmlLang, LANG_COOKIE } from "@/i18n/lang";
import { MESSAGES } from "@/i18n/messages";

/**
 * YunUI's model and provider marks come from this site (public/yunui-icons, copied from vendor/yunui/icons), never a third-party CDN.
 * YunUI reads its own strings (Confirm, Search, Thinking…) from `common`, `components` and `content` in messages/*.json
 * through next-intl, the way the YunUI docs ask for.
 */
const ADAPTERS: Partial<YunUIAdapters> = { iconBasePath: "/yunui-icons", useT: useTranslations as unknown as YunUIAdapters["useT"] };

/** YunUI components that fall back to their own English when a key is missing; that's expected, not an error. */
const onError = (e: IntlError) => {
  if (e.code === "MISSING_MESSAGE" && /^(common|components|content|capabilities)\./.test(e.message.replace(/^MISSING_MESSAGE: (Could not resolve `)?/, ""))) return;
  if (e.code === "ENVIRONMENT_FALLBACK") return;
  console.error(e);
};

/** The room's language on <html lang>, and in a cookie for what the server renders or says (API errors). */
function LangSync() {
  const locale = useLocale();
  useEffect(() => {
    document.documentElement.lang = htmlLang(locale);
    document.cookie = `${LANG_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  }, [locale]);
  return null;
}

/**
 * The language is the room's setting (persisted, synced with the account), so it lives on the client: the root
 * layout reads no cookie and the static shell stays static. The room only renders after it has mounted anyway.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const lang = useRoomPrefs((s) => s.lang);
  return (
    <NextIntlClientProvider locale={lang} messages={MESSAGES[lang]} onError={onError}>
      <YunUIProvider adapters={ADAPTERS}>
        <LangSync />
        {children}
      </YunUIProvider>
    </NextIntlClientProvider>
  );
}
