"use client";

import { LanguageSwitcher } from "@yuhuanowo/yunui/ai";
import { SettingRow } from "@yuhuanowo/yunui/patterns";
import { useTranslations } from "next-intl";
import { isLang, type Lang } from "@/i18n/lang";
import { useRoomPrefs } from "./store";

/** 語言 Language: each option is written in its own language, so it can be found from either side. */
const OPTIONS: { value: Lang; label: string }[] = [
  { value: "zh-TW", label: "繁體中文" }, // i18n: keep (each language in its own words)
  { value: "en", label: "English" },
];

export function LanguageRow() {
  const t = useTranslations("settings");
  const lang = useRoomPrefs((s) => s.lang);
  // the help sits in the row beside the control (not under the card), so the list that opens never lands on top of it
  return (
    <SettingRow
      stack={false}
      title={t("look.language")}
      description={t("look.languageHint")}
      control={
        <LanguageSwitcher variant="pill" align="right" label={t("look.language")} locales={OPTIONS} currentLocale={lang} onChange={(v) => isLang(v) && useRoomPrefs.getState().set({ lang: v })} />
      }
    />
  );
}
