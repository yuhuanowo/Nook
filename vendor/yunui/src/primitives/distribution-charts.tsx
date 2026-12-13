"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "../lib/cn";

/** Semantic roles used by the distribution charts. */
export type ChartTone = "accent" | "success" | "warning" | "error" | "info" | "neutral";

/** One host-supplied chart value. `null` means unavailable, while `0` is data. */
export interface ChartDatum {
  id: string;
  label: string;
  value: number | null;
  tone?: ChartTone;
  /** Explicit CSS color for this datum, when a semantic tone is insufficient. */
  color?: string;
}

export interface BarChartProps {
  /** Values must be nonnegative; negative and non-finite values are shown as unavailable. */
  data: readonly ChartDatum[];
  ariaLabel: string;
  formatValue?: (value: number) => string;
  emptyLabel?: string;
  unavailableLabel?: string;
  height?: number;
  onSelect?: (datum: ChartDatum) => void;
  /**
   * `default` keeps every bar at least 56 px wide (it scrolls when there are
   * many). `compact` fits a small card: bars share the width, tighter gaps,
   * smaller labels — for a week of values in a dashboard tile or widget.
   */
  density?: "default" | "compact";
  className?: string;
}

export interface DonutChartProps extends Omit<BarChartProps, "height"> {
  center?: ReactNode;
  size?: number;
  /** `compact` tightens the legend for small surfaces (widgets, sidebars): smaller text, whole percents, no minimum width. */
  density?: "default" | "compact";
}

export interface HeatmapProps {
  rows: readonly string[];
  columns: readonly string[];
  data: readonly (readonly (number | null)[])[];
  ariaLabel: string;
  formatValue?: (value: number) => string;
  emptyLabel?: string;
  unavailableLabel?: string;
  tone?: ChartTone;
  onSelect?: (rowIndex: number, columnIndex: number) => void;
  /**
   * `table` (default) prints each value in its cell. `compact` draws small
   * square cells without text — a calendar-style activity map; the value is
   * read in the line below the grid on hover or focus.
   */
  density?: "table" | "compact";
  /**
   * Compact only: `alternate` prints every other row label (2nd, 4th…, like a
   * contribution graph's Mon / Wed / Fri) when the rows are too short for all of
   * them. Every cell and the readout keep their full row name.
   */
  rowLabels?: "all" | "alternate";
  /**
   * The line under the grid that reads the hovered / focused cell. `false` drops
   * it for a short card (each cell then carries its value as a tooltip; the
   * accessible names are unchanged). @defaultValue true
   */
  readout?: boolean;
  className?: string;
}

const TONE_COLOR: Record<ChartTone, string> = {
  accent: "var(--accent-solid-strong)",
  success: "var(--success-solid-strong)",
  warning: "var(--warning-solid-strong)",
  error: "var(--danger-solid-strong)",
  info: "var(--info-solid-strong)",
  neutral: "var(--neutral-solid-strong)",
};

const TONE_TEXT: Record<ChartTone, string> = {
  accent: "var(--accent-on-solid-strong)",
  success: "var(--success-on-solid-strong)",
  warning: "var(--warning-on-solid-strong)",
  error: "var(--danger-on-solid-strong)",
  info: "var(--info-on-solid-strong)",
  neutral: "var(--neutral-on-solid-strong)",
};

const valueText = (value: number, formatValue?: (value: number) => string) =>
  formatValue ? formatValue(value) : String(value);

/** A vertical, horizontally scrollable comparison of nonnegative values. */
export function BarChart({
  data,
  ariaLabel,
  formatValue,
  emptyLabel = "No data",
  unavailableLabel = "Unavailable",
  height = 240,
  onSelect,
  density = "default",
  className,
}: BarChartProps) {
  const compact = density === "compact";
  const values = data.map((datum) =>
    typeof datum.value === "number" && Number.isFinite(datum.value) && datum.value >= 0 ? datum.value : null,
  );
  const max = Math.max(0, ...values.filter((value): value is number => value !== null));

  if (data.length === 0) {
    return <div role="img" aria-label={ariaLabel} className={cn("flex items-center justify-center text-sm text-muted-foreground", className)} style={{ height }}>{emptyLabel}</div>;
  }

  return (
    <div role="group" aria-label={ariaLabel} className={cn("w-full", className)}>
      {/* Every bar carries its own value label, so there is no separate y-axis:
          a fixed-width axis gutter collided with long formatted values. */}
      <div className="relative min-w-0 overflow-x-auto" style={{ height }}>
        <div className={cn("flex h-full min-w-0 items-end", compact ? "gap-1.5" : "gap-3 px-2")}>
        {data.map((datum, index) => {
          const value = values[index];
          const unavailable = value === null;
          const percent = value === null ? 0 : max > 0 ? (value / max) * 100 : 0;
          const color = datum.color ?? TONE_COLOR[datum.tone ?? "accent"];
          const text = unavailable ? unavailableLabel : valueText(value, formatValue);
          const label = `${datum.label}: ${text}`;
          return (
            <div key={`${datum.id}:${index}`} className={cn("group flex h-full flex-1 flex-col items-center justify-end", compact ? "min-w-0 gap-1" : "min-w-14 gap-1.5")}>
              <span className={cn("truncate text-center tabular-nums text-muted-foreground", compact ? "max-w-full text-[10px]" : "max-w-28 text-xs")}>{text}</span>
              {/* flex-1 (not h-full): the value and axis labels share the column height */}
              <div className="flex min-h-0 w-full flex-1 items-end justify-center border-b border-border/60">
                <div
                  role={onSelect ? "button" : "img"}
                  aria-label={label}
                  aria-disabled={onSelect ? unavailable || undefined : undefined}
                  tabIndex={0}
                  onClick={(event) => {
                    if (unavailable) return;
                    event.currentTarget.focus({ preventScroll: true });
                    onSelect?.(datum);
                  }}
                  onKeyDown={(event) => {
                    if (onSelect && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      if (!unavailable) onSelect(datum);
                    }
                  }}
                  className={cn(
                    "relative flex w-full max-w-12 justify-center rounded-t-md outline-none transition-[height,opacity] focus-visible:ring-2 focus-visible:ring-accent-solid-strong focus-visible:ring-offset-2",
                    unavailable ? "min-h-1 border border-dashed border-border bg-muted/50" : value === 0 ? "h-px" : "",
                    onSelect && !unavailable && "cursor-pointer hover:opacity-80",
                    onSelect && unavailable && "cursor-not-allowed",
                  )}
                  style={unavailable ? { height: "5%" } : { height: value === 0 ? "1px" : `${Math.max(percent, 2)}%`, backgroundColor: color }}
                  title={label}
                />
              </div>
              {/* compact columns can be narrower than a three-letter weekday ("Wed"): the label may spill into the gap instead of being cut to "W…" */}
              <span className={cn("text-center text-foreground", compact ? "text-[10px] whitespace-nowrap" : "max-w-28 truncate text-xs")}>{datum.label}</span>
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}

/** A proportional ring with a textual legend; negative/non-finite values are unavailable. */
export function DonutChart({
  data,
  ariaLabel,
  formatValue,
  emptyLabel = "No data",
  unavailableLabel = "Unavailable",
  center,
  size = 208,
  onSelect,
  density = "default",
  className,
}: DonutChartProps) {
  const compact = density === "compact";
  const values = data.map((datum) =>
    typeof datum.value === "number" && Number.isFinite(datum.value) && datum.value >= 0 ? datum.value : null,
  );
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const hasValidValues = values.some((value) => value !== null);
  let cursor = 0;
  const stops = data.flatMap((datum, index) => {
    const value = values[index];
    if (value === null || value <= 0 || total <= 0) return [];
    const start = (cursor / total) * 100;
    cursor += value;
    const end = (cursor / total) * 100;
    return [`${datum.color ?? TONE_COLOR[datum.tone ?? "accent"]} ${start}% ${end}%`];
  });
  const ring = total > 0
    ? `conic-gradient(${stops.join(", ")})`
    : "conic-gradient(var(--border) 0% 100%)";

  return (
    <figure role="group" aria-label={ariaLabel} className={cn("flex min-w-0 flex-wrap items-center justify-center", compact ? "gap-3" : "gap-6", className)}>
      <div className="relative shrink-0 rounded-full" style={{ width: `min(${size}px, 100%)`, aspectRatio: "1 / 1", background: ring }} aria-hidden="true">
        <div className={cn("absolute inset-[18%] flex items-center justify-center overflow-hidden rounded-full border border-border/60 bg-background px-2 text-center font-medium tabular-nums", compact ? "text-xs" : "text-sm")}>
          {center ?? (hasValidValues ? valueText(total, formatValue) : emptyLabel)}
        </div>
      </div>
      <ul className={cn("m-0 grid flex-1 list-none p-0", compact ? "min-w-0 gap-0.5" : "min-w-44 gap-2")}>
        {data.length === 0 ? <li className="text-sm text-muted-foreground">{emptyLabel}</li> : data.map((datum, index) => {
          const value = values[index];
          const available = value !== null;
          const percent = available && total > 0 ? (value / total) * 100 : null;
          const content = <>
            <span className={cn("shrink-0 rounded-sm", compact ? "mt-1 size-2" : "mt-1 size-2.5")} style={{ backgroundColor: available ? datum.color ?? TONE_COLOR[datum.tone ?? "accent"] : "var(--border)" }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{datum.label}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{available ? valueText(value, formatValue) : unavailableLabel}</span>
            <span className={cn("shrink-0 text-right text-muted-foreground tabular-nums", compact ? "w-8" : "w-12")}>{percent === null ? "—" : `${percent.toFixed(compact ? 0 : 1)}%`}</span>
          </>;
          return <li key={`${datum.id}:${index}`}>
            {onSelect ? (
              <button type="button" disabled={!available} className={cn("flex w-full items-start gap-2 rounded-md text-left", compact ? "px-1 py-0.5 text-xs" : "px-2 py-1 text-sm", "outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-accent-solid-strong disabled:cursor-not-allowed disabled:opacity-60")} onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onSelect(datum); }}>
                {content}
              </button>
            ) : <div className={cn("flex items-start gap-2", compact ? "px-1 py-0.5 text-xs" : "px-2 py-1 text-sm")}>{content}</div>}
          </li>;
        })}
      </ul>
    </figure>
  );
}

/** A semantic grid for comparing signed or unsigned values across named rows/columns. */
export function Heatmap({
  rows,
  columns,
  data,
  ariaLabel,
  formatValue,
  emptyLabel = "No data",
  unavailableLabel = "Unavailable",
  tone = "accent",
  onSelect,
  density = "table",
  rowLabels = "all",
  readout: showReadout = true,
  className,
}: HeatmapProps) {
  const [active, setActive] = useState({ row: 0, column: 0 });
  const [hovered, setHovered] = useState<{ row: number; column: number } | null>(null);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const color = TONE_COLOR[tone];
  const values = useMemo(() => rows.flatMap((_, rowIndex) => columns.map((_, columnIndex) => {
    const value = data[rowIndex]?.[columnIndex];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  })), [rows, columns, data]);
  const maxMagnitude = Math.max(0, ...values.filter((value): value is number => value !== null).map(Math.abs));
  const hasCells = rows.length > 0 && columns.length > 0;
  const rowCount = rows.length;
  const columnCount = columns.length;
  const readout = hovered ?? active;
  const activeRow = Math.min(active.row, Math.max(rowCount - 1, 0));
  const activeColumn = Math.min(active.column, Math.max(columnCount - 1, 0));
  const compact = density === "compact";
  // compact cells are narrower than a date label: label every few columns
  const labelEvery = compact ? Math.max(1, Math.ceil(columnCount / 6)) : 1;

  useEffect(() => {
    setActive({ row: 0, column: 0 });
    setHovered(null);
    refs.current = [];
  }, [rowCount, columnCount]);

  const focusCell = (row: number, column: number) => {
    const next = { row: Math.max(0, Math.min(rowCount - 1, row)), column: Math.max(0, Math.min(columnCount - 1, column)) };
    setActive(next);
    refs.current[next.row * columnCount + next.column]?.focus();
  };

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) => {
    let nextRow = row;
    let nextColumn = column;
    if (event.key === "ArrowUp") nextRow--;
    else if (event.key === "ArrowDown") nextRow++;
    else if (event.key === "ArrowLeft") nextColumn--;
    else if (event.key === "ArrowRight") nextColumn++;
    else if (event.key === "Home") nextColumn = 0;
    else if (event.key === "End") nextColumn = columnCount - 1;
    else return;
    event.preventDefault();
    focusCell(nextRow, nextColumn);
  };

  if (!hasCells) return <div role="img" aria-label={ariaLabel} className={cn("p-4 text-sm text-muted-foreground", className)}>{emptyLabel}</div>;

  return (
    <div className={cn("min-w-0", className)}>
      {/* one grid for the whole table (rows are display:contents), so every column
          lines up — separate per-row grids sized their 1fr tracks independently */}
      <div className={cn("max-w-full overflow-x-auto", !compact && "rounded-md border border-border/60")}>
        <div
          role="grid"
          aria-label={ariaLabel}
          className={cn("grid", compact ? "w-full gap-[3px]" : "w-max min-w-full")}
          style={{ gridTemplateColumns: compact ? `auto repeat(${columnCount}, minmax(0.625rem, 1fr))` : `minmax(4rem,auto) repeat(${columnCount}, minmax(3.25rem, 1fr))` }}
        >
          <div role="row" className="contents">
            <span role="columnheader" className={cn(compact ? "" : "sticky left-0 z-10 border-b border-border/60 bg-background p-2")} />
            {columns.map((column, index) => (
              <span
                key={`${column}:${index}`}
                role="columnheader"
                aria-label={column}
                className={cn(
                  "text-xs font-medium text-muted-foreground",
                  compact ? "overflow-visible pb-1 text-[0.6875rem] leading-none whitespace-nowrap tabular-nums" : "border-b border-border/60 p-2 text-center",
                )}
              >
                {/* a label overflows to the right: none on the last column or two, where it would run off the card */}
                {compact && (index % labelEvery !== 0 || (index > 0 && columnCount - index < 3)) ? "" : column}
              </span>
            ))}
          </div>
          {rows.map((row, rowIndex) => <div key={`${row}:${rowIndex}`} role="row" className="contents">
            <span role="rowheader" className={cn("flex items-center text-xs font-medium", !compact && "sticky left-0 z-10 bg-background", compact ? "pr-1.5 text-[0.6875rem] leading-none text-muted-foreground" : "px-2 py-1", !compact && rowIndex < rowCount - 1 && "border-b border-border/40")}>{compact && rowLabels === "alternate" && rowIndex % 2 === 0 ? <span className="sr-only">{row}</span> : row}</span>
            {columns.map((column, columnIndex) => {
              const index = rowIndex * columnCount + columnIndex;
              const value = values[index];
              const unavailable = value === null;
              const label = `${row}, ${column}: ${unavailable ? unavailableLabel : valueText(value, formatValue)}`;
              const opacity = unavailable || maxMagnitude === 0 ? 0 : Math.max(0.12, Math.abs(value) / maxMagnitude);
              const empty = !unavailable && value === 0;
              return <div key={`${rowIndex}:${columnIndex}`} className={cn("group relative", !compact && "p-1", !compact && rowIndex < rowCount - 1 && "border-b border-border/40")}>
                <button
                  ref={(node) => { refs.current[index] = node; }}
                  type="button"
                  role="gridcell"
                  aria-label={label}
                  tabIndex={activeRow === rowIndex && activeColumn === columnIndex ? 0 : -1}
                  onFocus={() => setActive({ row: rowIndex, column: columnIndex })}
                  onMouseEnter={() => setHovered({ row: rowIndex, column: columnIndex })}
                  onMouseLeave={() => setHovered(null)}
                  onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true });
                    setActive({ row: rowIndex, column: columnIndex });
                    onSelect?.(rowIndex, columnIndex);
                  }}
                  onKeyDown={(event) => moveFocus(event, rowIndex, columnIndex)}
                  className={cn(
                    "relative flex w-full items-center justify-center outline-none focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-accent-solid-strong",
                    compact
                      ? cn("aspect-square rounded-[3px] transition-[box-shadow] hover:ring-1 hover:ring-foreground/50", unavailable ? "border border-dashed border-border/60" : empty && "bg-muted")
                      : cn("h-9 min-w-12 rounded-sm border border-border/50 text-xs tabular-nums", unavailable ? "border-dashed bg-muted/50 text-muted-foreground" : "hover:border-foreground/60"),
                  )}
                  style={unavailable || (compact && empty) ? undefined : { backgroundColor: `color-mix(in srgb, ${color} ${opacity * 100}%, transparent)`, color: opacity >= 0.55 ? TONE_TEXT[tone] : "var(--foreground)" }}
                  title={compact && showReadout ? undefined : label}
                >
                  {!compact && <span className="max-w-full truncate px-1">{unavailable ? unavailableLabel : valueText(value, formatValue)}</span>}
                </button>
              </div>;
            })}
          </div>)}
        </div>
      </div>
      {showReadout && (() => {
        const row = rows[readout.row];
        const column = columns[readout.column];
        const value = data[readout.row]?.[readout.column];
        if (row === undefined || column === undefined) return null;
        const available = typeof value === "number" && Number.isFinite(value);
        return <p aria-live="polite" className="mt-2 break-words text-xs text-muted-foreground">{row} · {column}: {available ? valueText(value, formatValue) : unavailableLabel}</p>;
      })()}
    </div>
  );
}
