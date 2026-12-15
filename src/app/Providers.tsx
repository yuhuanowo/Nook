"use client";

import "@/lib/zod-csp";
import { Suspense, use, useEffect, useState } from "react";
import { NextIntlClientProvider, useLocale, useTranslations, type IntlError } from "next-intl";
import { YunUIProvider, type YunUIAdapters } from "@yuhuanowo/yunui/adapters";
import { useRoomPrefs } from "@/features/room/store";
import { htmlLang, LANG_COOKIE } from "@/i18n/lang";
import { loadMessages } from "@/i18n/catalog";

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
 * Only the active language's catalogue is loaded (a chunk of its own; hydration waits for it, the server's HTML stays
 * on screen meanwhile); switching language fetches the other one, then swaps locale and messages together.
 */
function Intl({ children }: { children: React.ReactNode }) {
  const lang = useRoomPrefs((s) => s.lang);
  const [active, setActive] = useState(lang);
  // always called, on the same promise per language (already marked done when loaded), so the hook order never changes
  const messages = use(loadMessages(active));
  useEffect(() => {
    if (lang !== active) void loadMessages(lang).then(() => setActive(lang));
  }, [lang, active]);
  return (
    <NextIntlClientProvider locale={active} messages={messages} onError={onError}>
      <YunUIProvider adapters={ADAPTERS}>
        <LangSync />
        {children}
      </YunUIProvider>
    </NextIntlClientProvider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Intl>{children}</Intl>
    </Suspense>
  );
}
