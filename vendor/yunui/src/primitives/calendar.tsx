// =====================================================
// CALENDAR
// A controlled month (or single-week) grid for picking a day and seeing which
// days have something on them. Presentational: the host owns the visible month,
// the selected day and what the marks mean.
// =====================================================

"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/cn";

/** A day as `YYYY-MM-DD` (local calendar date, no time zone). */
export type CalendarDay = string;

export interface CalendarLabels {
  /** Previous month / week button. @defaultValue "Previous month" (week view: "Previous week") */
  previous?: string;
  /** Next month / week button. @defaultValue "Next month" (week view: "Next week") */
  next?: string;
  /** Jump back to today. @defaultValue "Today" */
  today?: string;
  /** Accessible name for the grid. @defaultValue "Calendar" */
  grid?: string;
  /** Names a day button, e.g. `(day, marks) => "December 9, 2 events"`. @defaultValue the ISO date */
  day?: (day: CalendarDay, markCount: number) => string;
}

export interface CalendarProps {
  /** Any day inside the month (or week) to show. */
  month: CalendarDay;
  /** Called with a day inside the month / week the user moved to. */
  onMonthChange: (month: CalendarDay) => void;
  /** The selected day. */
  selected?: CalendarDay | null;
  /** Called when a day is picked (click, Enter / Space). */
  onSelect?: (day: CalendarDay) => void;
  /** "Today" for highlighting and the today button. @defaultValue the local date */
  today?: CalendarDay;
  /** Days with something on them: up to three dot colours each (CSS colours). */
  marks?: Readonly<Record<CalendarDay, readonly string[]>>;
  /** First column. @defaultValue 1 (Monday) */
  weekStartsOn?: 0 | 1;
  /** `month` (default) draws the whole month; `week` one row around `month`. */
  view?: "month" | "week";
  /** Weekday headings, Sunday first. @defaultValue ["S","M","T","W","T","F","S"] */
  weekdays?: readonly string[];
  /** Month heading. @defaultValue `${year}-${month}` */
  formatMonth?: (year: number, month: number) => string;
  /** Hide the heading row (month name and arrows), e.g. when the host draws its own. */
  hideHeader?: boolean;
  /** `md` (default) has 32 px days; `sm` 28 px with smaller type, for cards and widgets. */
  size?: "sm" | "md";
  /** Days that can't be picked (shown faded, skipped by Enter / click), e.g. before a minimum. */
  disabled?: (day: CalendarDay) => boolean;
  /** Every string the control announces. */
  labels?: CalendarLabels;
  className?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date): CalendarDay => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (k: CalendarDay) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const addDays = (k: CalendarDay, n: number) => {
  const d = parse(k);
  d.setDate(d.getDate() + n);
  return keyOf(d);
};
const addMonths = (k: CalendarDay, n: number) => {
  const d = parse(k);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return keyOf(d);
};
const startOfWeek = (k: CalendarDay, weekStartsOn: 0 | 1) => {
  const d = parse(k);
  return addDays(k, -((d.getDay() - weekStartsOn + 7) % 7));
};

/** The days to draw: whole weeks covering the month (or the one week). */
function gridDays(month: CalendarDay, view: "month" | "week", weekStartsOn: 0 | 1): CalendarDay[] {
  if (view === "week") {
    const start = startOfWeek(month, weekStartsOn);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const m = parse(month);
  const first = keyOf(new Date(m.getFullYear(), m.getMonth(), 1));
  const last = keyOf(new Date(m.getFullYear(), m.getMonth() + 1, 0));
  const start = startOfWeek(first, weekStartsOn);
  const days: CalendarDay[] = [];
  for (let k = start; days.length < 42; k = addDays(k, 1)) {
    days.push(k);
    if (k >= last && days.length % 7 === 0) break;
  }
  return days;
}

/**
 * A month (or week) of days you can move through and pick from, with up to three
 * coloured marks per day. Keyboard: arrows move a day / week, PageUp / PageDown a
 * month (a week in week view), Home / End the start / end of the week, Enter or
 * Space picks. One Tab stop (roving tabindex).
 */
export const Calendar = React.forwardRef<HTMLDivElement, CalendarProps>(function Calendar(
  { month, onMonthChange, selected, onSelect, today: todayProp, marks, weekStartsOn = 1, view = "month", weekdays, formatMonth, hideHeader = false, size = "md", disabled, labels, className },
  ref,
) {
  const today = todayProp ?? keyOf(new Date());
  const days = gridDays(month, view, weekStartsOn);
  const m = parse(month);
  const inMonth = (k: CalendarDay) => view === "week" || parse(k).getMonth() === m.getMonth();
  // the focusable day: the selected one if it's shown, else today, else the first of the month
  const [focus, setFocus] = React.useState<CalendarDay | null>(null);
  const roving = focus && days.includes(focus) ? focus : selected && days.includes(selected) ? selected : days.includes(today) ? today : days.find(inMonth)!;
  const buttons = React.useRef(new Map<CalendarDay, HTMLButtonElement>());
  const [pendingFocus, setPendingFocus] = React.useState<CalendarDay | null>(null);
  React.useEffect(() => {
    if (!pendingFocus) return;
    buttons.current.get(pendingFocus)?.focus();
    setPendingFocus(null);
  }, [pendingFocus, days]);

  const heads = weekdays ?? ["S", "M", "T", "W", "T", "F", "S"];
  const ordered = weekStartsOn === 1 ? [...heads.slice(1), heads[0]] : [...heads];
  const move = (n: number) => onMonthChange(view === "week" ? addDays(month, n * 7) : addMonths(month, n));
  const go = (to: CalendarDay) => {
    setFocus(to);
    if (!days.includes(to) || (view === "month" && !inMonth(to))) onMonthChange(to);
    setPendingFocus(to);
  };
  const onKey = (e: React.KeyboardEvent, day: CalendarDay) => {
    const keys: Record<string, () => CalendarDay> = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      PageUp: () => (view === "week" ? addDays(day, -7) : addMonths(day, -1)),
      PageDown: () => (view === "week" ? addDays(day, 7) : addMonths(day, 1)),
      Home: () => startOfWeek(day, weekStartsOn),
      End: () => addDays(startOfWeek(day, weekStartsOn), 6),
    };
    const to = keys[e.key]?.();
    if (!to) return;
    e.preventDefault();
    go(to);
  };

  const sm = size === "sm";
  const navButton =
    "inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-(--bg-hover) hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20";
  const showToday = !days.includes(today) || (view === "month" && !inMonth(today));

  return (
    <div ref={ref} className={cn("select-none", className)}>
      {!hideHeader && (
        <div className={cn("flex items-center gap-1", sm ? "mb-0.5" : "mb-1.5")}>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{formatMonth ? formatMonth(m.getFullYear(), m.getMonth() + 1) : `${m.getFullYear()}-${pad(m.getMonth() + 1)}`}</span>
          {showToday && (
            <button type="button" onClick={() => onMonthChange(today)} className="h-7 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-(--bg-hover) hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20">
              {labels?.today ?? "Today"}
            </button>
          )}
          <button type="button" aria-label={labels?.previous ?? (view === "week" ? "Previous week" : "Previous month")} onClick={() => move(-1)} className={navButton}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label={labels?.next ?? (view === "week" ? "Next week" : "Next month")} onClick={() => move(1)} className={navButton}>
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      <div role="grid" aria-label={labels?.grid ?? "Calendar"} className="grid grid-cols-7 gap-y-0.5 text-center">
        <div role="row" className="contents">
          {ordered.map((h, i) => (
            <span key={i} role="columnheader" className={cn("font-medium text-muted-foreground", sm ? "pb-0.5 text-[10px]" : "pb-1 text-[11px]")}>
              {h}
            </span>
          ))}
        </div>
        {Array.from({ length: days.length / 7 }, (_, w) => (
          <div key={w} role="row" className="contents">
            {days.slice(w * 7, w * 7 + 7).map((day) => {
              const dots = marks?.[day] ?? [];
              const isSel = day === selected;
              const isToday = day === today;
              const out = !inMonth(day);
              const off = disabled?.(day) ?? false;
              return (
                <span key={day} role="gridcell" aria-selected={isSel} className="flex justify-center">
                  <button
                    ref={(el) => {
                      if (el) buttons.current.set(day, el);
                      else buttons.current.delete(day);
                    }}
                    type="button"
                    tabIndex={day === roving ? 0 : -1}
                    aria-label={labels?.day ? labels.day(day, dots.length) : day}
                    aria-current={isToday ? "date" : undefined}
                    aria-disabled={off || undefined}
                    onClick={() => {
                      setFocus(day);
                      if (!off) onSelect?.(day);
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && onSelect) {
                        e.preventDefault();
                        if (!off) onSelect(day);
                        return;
                      }
                      onKey(e, day);
                    }}
                    className={cn(
                      "relative flex flex-col items-center justify-center rounded-lg tabular-nums transition-colors",
                      sm ? "size-7 text-[11px]" : "size-8 text-xs",
                      " focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                      isSel ? "bg-primary font-semibold text-primary-foreground" : off ? "cursor-default" : "hover:bg-(--bg-hover)",
                      !isSel && isToday && "font-semibold text-primary ring-1 ring-primary/50 ring-inset",
                      !isSel && (out || off) && "text-muted-foreground/50",
                      off && "line-through decoration-muted-foreground/40",
                    )}
                  >
                    {parse(day).getDate()}
                    {dots.length > 0 && (
                      <span className="absolute bottom-0.5 flex gap-0.5" aria-hidden>
                        {dots.slice(0, 3).map((c, i) => (
                          <span key={i} className="size-1 rounded-full" style={{ background: isSel ? "currentColor" : c }} />
                        ))}
                      </span>
                    )}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
});

/** Helpers hosts often need with the calendar (local dates as `YYYY-MM-DD`). */
export const calendarDay = { keyOf, parse, addDays, addMonths };
