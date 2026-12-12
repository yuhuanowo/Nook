"use client";

import { DatePicker, type DatePickerProps } from "@yuhuanowo/yunui";

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

/** "12 月 24 日 週四" (the year only when it isn't this one) */
const format = (day: string) => {
  const d = new Date(`${day}T00:00`);
  return d.toLocaleDateString("zh-TW", { year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric", month: "long", day: "numeric", weekday: "short" });
};

/**
 * YunUI's DatePicker in Nook's words: Chinese weekdays and months, "今天", our date format.
 * Use it instead of <input type="date">, which drew the browser's own control ("年/月/日").
 */
export function DateField(props: Omit<DatePickerProps, "weekdays" | "formatMonth" | "labels"> & { labels?: DatePickerProps["labels"] }) {
  return (
    <DatePicker
      formatValue={format}
      {...props}
      weekdays={WEEK}
      formatMonth={(y, m) => (y === new Date().getFullYear() ? `${m} 月` : `${y} 年 ${m} 月`)}
      labels={{ previous: "上個月", next: "下個月", today: "今天", grid: "選日期", clear: "清除", day: (d) => format(d), ...props.labels }}
    />
  );
}
