"use client";

/**
 * The widget kit, built from YunUI so widgets speak its design language (tokens,
 * type, radius, charts) instead of a look of their own:
 *
 *   Caption  12 px muted label with the widget's glyph            (parts.tsx)
 *   Hero     the one big number / word (semibold, tabular, like StatCard's value)
 *   Meta     12 px muted context
 *   Ring     YunUI Gauge
 *   Meter    YunUI Progress
 *   Bars     YunUI BarChart (compact density)
 *   Empty    YunUI EmptyState (compact size)
 *
 * Colour: YunUI's accent, which follows the chosen 主色 (the room sets accentSource "brand").
 */
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from "lucide-react";
import { BarChart, EmptyState, Gauge, Progress, cn } from "@yuhuanowo/yunui";

/** the accent as a CSS colour, for the few marks YunUI has no component for (dots, timeline blocks) */
export const TINT = "var(--accent-solid-strong)";

export function Hero({ children, className, ...rest }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("leading-none font-semibold tabular-nums", className)} suppressHydrationWarning {...rest}>
      {children}
    </p>
  );
}

export function Meta({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("truncate text-xs text-muted-foreground", className)}>{children}</p>;
}

/** Progress around a centre (value 0..1). */
export function Ring({ value, size = 64, stroke = 7, children, className, label }: { value: number; size?: number; stroke?: number; children?: React.ReactNode; className?: string; label?: string }) {
  return (
    <Gauge
      value={Math.max(0, Math.min(1, value)) * 100}
      size={size}
      thickness={stroke}
      tone="accent"
      ariaLabel={label}
      label={<span className="flex flex-col items-center leading-none">{children}</span>}
      className={cn("shrink-0", className)}
    />
  );
}

/** A thin linear meter (value 0..1). */
export function Meter({ value, className, label }: { value: number; className?: string; label?: string }) {
  return <Progress value={Math.max(0, Math.min(1, value)) * 100} label={label} className={cn("h-1.5", className)} />;
}

/** A week (or any few values) as bars; the highlighted one in the accent, the rest neutral. */
export function Bars({
  values,
  labels,
  highlight,
  height = 56,
  format = (n) => String(Math.round(n)),
  label = "",
  className,
}: {
  values: number[];
  labels: string[];
  highlight?: number;
  height?: number;
  showValues?: boolean;
  format?: (n: number) => string;
  label?: string;
  className?: string;
}) {
  return (
    <BarChart
      density="compact"
      height={height}
      ariaLabel={label || labels.map((l, i) => `${l} ${format(values[i])}`).join("，")}
      formatValue={format}
      data={values.map((v, i) => ({ id: String(i), label: labels[i], value: v, tone: i === highlight ? "accent" : "neutral" }))}
      className={className}
    />
  );
}

/** Nothing to show yet: YunUI's compact empty state (glyph tile, one line, maybe an action). */
export function Empty({ icon: Icon, children, detail, action, className }: { icon: LucideIcon; children: string; detail?: string; action?: React.ReactNode; className?: string; compact?: boolean }) {
  return (
    <EmptyState
      size="compact"
      icon={<Icon />}
      title={children}
      description={detail}
      action={action ? <div className="nook-widget-ctl">{action}</div> : undefined}
      className={cn("nook-empty nook-empty-state my-auto", className)}
    />
  );
}

/* ---------------- weather glyphs (WMO codes) ---------------- */

/** the catalogue key (`wmo.<key>`) and the glyph for a WMO weather code */
export function wmo(code: number, isDay = true): { label: WmoKey; Icon: LucideIcon } {
  if (code >= 95) return { label: "thunder", Icon: CloudLightning };
  if (code >= 85 || (code >= 71 && code <= 77)) return { label: "snow", Icon: CloudSnow };
  if (code >= 80 || (code >= 61 && code <= 67)) return { label: "rain", Icon: CloudRain };
  if (code >= 51) return { label: "drizzle", Icon: CloudDrizzle };
  if (code >= 45) return { label: "fog", Icon: CloudFog };
  if (code === 3) return { label: "overcast", Icon: Cloud };
  if (code === 2) return { label: "cloudy", Icon: isDay ? CloudSun : Cloud };
  if (code === 1) return { label: "partly", Icon: isDay ? CloudSun : Moon };
  return { label: "clear", Icon: isDay ? Sun : Moon };
}
export type WmoKey = "thunder" | "snow" | "rain" | "drizzle" | "fog" | "overcast" | "cloudy" | "partly" | "clear";
