"use client";

/**
 * The widget design kit: one type scale, one ring, one bar chart, one empty state, so every
 * widget reads the same way (iOS widgets: a quiet caption, one big thing, a little context).
 *
 *   Caption  12 px, muted, with the widget's glyph           (parts.tsx)
 *   Hero     the one big number / word
 *   Meta     12 px muted context under it
 *   Ring     progress around something (goal, countdown, pomodoro)
 *   Bars     a small chart with labels (and today picked out)
 *   Empty    a glyph in a soft circle, one line of what to do, an optional action
 */
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from "lucide-react";
import { cn } from "@yuhuanowo/yunui";

/** the widget's colour: the accent unless a widget sets its own (--w-tint on the card) */
export const TINT = "var(--w-tint, var(--nook-accent))";

export function Hero({ children, className, ...rest }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("leading-none font-semibold tracking-tight tabular-nums", className)} suppressHydrationWarning {...rest}>
      {children}
    </p>
  );
}

export function Meta({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("truncate text-xs text-muted-foreground", className)}>{children}</p>;
}

/** Progress around a centre (0..1). */
export function Ring({ value, size = 64, stroke = 7, children, className, label }: { value: number; size?: number; stroke?: number; children?: React.ReactNode; className?: string; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div
      className={cn("relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      role={label ? "progressbar" : undefined}
      aria-label={label}
      aria-valuenow={label ? Math.round(v * 100) : undefined}
      aria-valuemax={label ? 100 : undefined}
    >
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.14} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={TINT}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: "stroke-dashoffset 600ms var(--nook-ease)" }}
        />
      </svg>
      <div className="relative grid place-items-center text-center">{children}</div>
    </div>
  );
}

/** A thin linear meter (0..1). */
export function Meter({ value, className, label }: { value: number; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-foreground/12", className)} role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${v * 100}%`, background: TINT }} />
    </div>
  );
}

/** A small bar chart: one bar per value, a label under each, the highlighted one in the tint. */
export function Bars({
  values,
  labels,
  highlight,
  height = 56,
  showValues = false,
  format = (n) => String(Math.round(n)),
  className,
}: {
  values: number[];
  labels: string[];
  highlight?: number;
  height?: number;
  showValues?: boolean;
  format?: (n: number) => string;
  className?: string;
}) {
  const max = Math.max(1, ...values);
  return (
    <div className={cn("flex items-end gap-1.5", className)} aria-label={labels.map((l, i) => `${l} ${format(values[i])}`).join("，")}>
      {values.map((v, i) => {
        const on = i === highlight;
        return (
          <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            {showValues && <span className={cn("text-[10px] tabular-nums", on ? "text-foreground" : "text-muted-foreground", v <= 0 && "opacity-0")}>{format(v)}</span>}
            <div className="flex w-full flex-col justify-end overflow-hidden rounded-md bg-foreground/10" style={{ height }}>
              <div
                className={cn("w-full rounded-md transition-[height] duration-500", !on && "bg-foreground/35")}
                style={{ height: `${v > 0 ? Math.max(8, (v / max) * 100) : 0}%`, ...(on ? { background: TINT } : {}) }}
              />
            </div>
            <span className={cn("text-[10px]", on ? "font-semibold text-foreground" : "text-muted-foreground")}>{labels[i]}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Nothing to show yet: a glyph, one line of what to do, maybe a button (instead of a bare sentence). */
export function Empty({ icon: Icon, children, action, className, compact }: { icon: LucideIcon; children: React.ReactNode; action?: React.ReactNode; className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex flex-1 flex-col items-start justify-end gap-2", className)}>
      <span className="grid size-9 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${TINT} 22%, transparent)`, color: TINT }} aria-hidden>
        <Icon className="size-[18px]" />
      </span>
      <p className={cn("text-sm leading-snug text-foreground/85", compact && "text-xs")}>{children}</p>
      {action && <div className="nook-widget-ctl">{action}</div>}
    </div>
  );
}

/** A widget's own picture behind its content (weather sky, artwork…), only in its "自動" look. */
export function Backdrop({ style, className }: { style: React.CSSProperties; className?: string }) {
  return <div className={cn("nook-widget-backdrop pointer-events-none absolute inset-0 -z-10", className)} style={style} aria-hidden />;
}

/* ---------------- weather glyphs (WMO codes) ---------------- */

export function wmo(code: number, isDay = true): { label: string; Icon: LucideIcon } {
  if (code >= 95) return { label: "雷雨", Icon: CloudLightning };
  if (code >= 85 || (code >= 71 && code <= 77)) return { label: "下雪", Icon: CloudSnow };
  if (code >= 80 || (code >= 61 && code <= 67)) return { label: "下雨", Icon: CloudRain };
  if (code >= 51) return { label: "毛毛雨", Icon: CloudDrizzle };
  if (code >= 45) return { label: "有霧", Icon: CloudFog };
  if (code === 3) return { label: "陰", Icon: Cloud };
  if (code === 2) return { label: "多雲", Icon: isDay ? CloudSun : Cloud };
  if (code === 1) return { label: "晴時多雲", Icon: isDay ? CloudSun : Moon };
  return { label: "晴", Icon: isDay ? Sun : Moon };
}

/** The sky behind the weather widget: by condition and day / night (iOS Weather style). */
export function skyGradient(code: number, isDay: boolean): string {
  const wet = code >= 51;
  const grey = code === 3 || code >= 45;
  if (!isDay) return wet || grey ? "linear-gradient(170deg,#1b2433,#2b3442)" : "linear-gradient(170deg,#0b1430,#1d2b5a)";
  if (code >= 95) return "linear-gradient(170deg,#2e3442,#4b5263)";
  if (wet) return "linear-gradient(170deg,#4a5d78,#6f8299)";
  if (grey) return "linear-gradient(170deg,#6b7a8f,#8e9bb0)";
  return "linear-gradient(170deg,#2f7fd6,#5fb0f0)";
}
