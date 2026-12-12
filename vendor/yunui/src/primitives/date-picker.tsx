// =====================================================
// DATE PICKER
// A field that shows a day and opens the Calendar to pick one. Looks like
// Input (same height, border, radius, focus ring); the value is a
// `YYYY-MM-DD` string so it round-trips with forms and storage.
// =====================================================

"use client";

import * as React from "react";
import { CalendarDays, X } from "lucide-react";
import { cn } from "../lib/cn";
import { Calendar, calendarDay, type CalendarDay, type CalendarLabels } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export interface DatePickerLabels extends CalendarLabels {
  /** Clears the value (shown when `clearable`). @defaultValue "Clear" */
  clear?: string;
}

export interface DatePickerProps {
  /** The picked day, `YYYY-MM-DD`, or empty. */
  value: CalendarDay | "" | null | undefined;
  /** Called with the picked day, or `""` when cleared. */
  onChange: (value: CalendarDay | "") => void;
  /** Shown when there's no value. */
  placeholder?: string;
  /** Earliest day that can be picked (`YYYY-MM-DD`). */
  min?: CalendarDay;
  /** Latest day that can be picked (`YYYY-MM-DD`). */
  max?: CalendarDay;
  /** How the picked day reads in the field. @defaultValue the locale's short date */
  formatValue?: (day: CalendarDay) => string;
  /** Weekday headings, Sunday first (passed to Calendar). */
  weekdays?: readonly string[];
  /** Month heading (passed to Calendar). */
  formatMonth?: (year: number, month: number) => string;
  /** First column. @defaultValue 1 (Monday) */
  weekStartsOn?: 0 | 1;
  /** A small ✕ in the field empties it. */
  clearable?: boolean;
  /** `sm` is 32 px tall (cards, widgets, toolbars); `md` 40 px like Input. @defaultValue "md" */
  size?: "sm" | "md";
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  labels?: DatePickerLabels;
  className?: string;
}

const defaultFormat = (day: CalendarDay) => calendarDay.parse(day).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", weekday: "short" });

/** Pick a day from a calendar in a popover; keyboard: the calendar's own (arrows, PageUp/Down, Enter), Escape closes. */
export const DatePicker = React.forwardRef<HTMLButtonElement, DatePickerProps>(function DatePicker(
  {
    value,
    onChange,
    placeholder,
    min,
    max,
    formatValue = defaultFormat,
    weekdays,
    formatMonth,
    weekStartsOn = 1,
    clearable = false,
    size = "md",
    disabled,
    id,
    "aria-label": ariaLabel,
    labels,
    className,
  },
  ref,
) {
  const [open, setOpen] = React.useState(false);
  const today = calendarDay.keyOf(new Date());
  const [month, setMonth] = React.useState<CalendarDay>(value || min || today);
  // reopening shows the month of the current value
  React.useEffect(() => {
    if (open) setMonth(value || (min && min > today ? min : today));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const outside = React.useCallback((d: CalendarDay) => (min ? d < min : false) || (max ? d > max : false), [min, max]);
  const sm = size === "sm";
  return (
    <Popover open={open} onOpenChange={(o) => !disabled && setOpen(o)}>
      <div className={cn("relative", className)}>
        <PopoverTrigger asChild>
          <button
            ref={ref}
            id={id}
            type="button"
            disabled={disabled}
            aria-label={ariaLabel}
            aria-haspopup="dialog"
            className={cn(
              "flex w-full items-center gap-2 border border-border bg-background text-left outline-none transition-colors",
              sm ? "h-8 rounded-lg px-3 text-sm" : "h-10 rounded-xl px-4 text-base md:text-sm",
              "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 data-[state=open]:border-ring",
              "disabled:cursor-not-allowed disabled:opacity-50",
              clearable && value && "pr-8",
            )}
          >
            <CalendarDays aria-hidden className={cn("shrink-0 text-muted-foreground", sm ? "size-3.5" : "size-4")} />
            <span className={cn("min-w-0 flex-1 truncate tabular-nums", !value && "text-muted-foreground")}>{value ? formatValue(value) : placeholder}</span>
          </button>
        </PopoverTrigger>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label={labels?.clear ?? "Clear"}
            onClick={() => onChange("")}
            className="absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-(--bg-hover) hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent align="start" className="w-auto min-w-0 p-3">
        <Calendar
          month={month}
          onMonthChange={setMonth}
          selected={value || null}
          onSelect={(d) => {
            onChange(d);
            setOpen(false);
          }}
          today={today}
          weekdays={weekdays}
          formatMonth={formatMonth}
          weekStartsOn={weekStartsOn}
          disabled={min || max ? outside : undefined}
          labels={labels}
        />
      </PopoverContent>
    </Popover>
  );
});
