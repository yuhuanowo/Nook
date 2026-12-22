"use client";

import { useLocale, useTranslations, useFormatter } from "next-intl";
import { DatePicker, type DatePickerProps } from "@yuhuanowo/yunui";
import { useMounted } from "@/engines/scene/text-hooks";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/**
 * YunUI's DatePicker in Nook's words: Chinese weekdays and months, "今天", our date format.
 * Use it instead of <input type="date">, which drew the browser's own control ("年/月/日").
 */
export function DateField(props: Omit<DatePickerProps, "weekdays" | "formatMonth" | "labels"> & { labels?: DatePickerProps["labels"] }) {
  const t = useTranslations("date");
  const format = useFormatter();
  const locale = useLocale();
  // the server doesn't know the room's language: locale-dependent text waits for mount
  const mounted = useMounted();
  /** "12 月 24 日 週四" (the year only when it isn't this one) */
  const day = (value: string) => {
    if (!mounted) return "";
    const d = new Date(`${value}T00:00`);
    return format.dateTime(d, { year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric", month: "long", day: "numeric", weekday: "short" });
  };
  const tk = (k: string) => (mounted ? (t as unknown as (key: string) => string)(k) : "");
  return (
    <DatePicker
      formatValue={day}
      {...props}
      weekdays={WEEKDAYS.map((k) => tk(`weekday.${k}`))}
      formatMonth={(y, m) => {
        if (!mounted) return "";
        // Chinese writes the number ("12 月"), English the name ("December")
        const month = locale === "en" ? format.dateTime(new Date(y, m - 1, 1), { month: "long" }) : String(m);
        return y === new Date().getFullYear() ? t("month", { month }) : t("yearMonth", { y, month });
      }}
      labels={{ previous: tk("prev"), next: tk("next"), today: tk("today"), grid: tk("grid"), clear: tk("clear"), day, ...props.labels }}
    />
  );
}
