"use client";

import { cn } from "@yuhuanowo/yunui";
import type { SizeKey, WidgetId, WidgetKey, WidgetOpts } from "./store";
import type { Size } from "./grid";

export const SIZES: Record<SizeKey, Size & { label: string }> = {
  s: { w: 1, h: 1, label: "小" },
  m: { w: 2, h: 1, label: "中" },
  l: { w: 2, h: 2, label: "大" },
};

/** A widget's own setting (iOS "Edit Widget"): pick one of a few values. */
export interface WidgetOption {
  key: string;
  label: string;
  choices: { value: string; label: string }[];
  initial: string;
}

export type WidgetCategory = "time" | "study" | "room";
export const CATEGORIES: { value: WidgetCategory; label: string }[] = [
  { value: "time", label: "時間" },
  { value: "study", label: "讀書" },
  { value: "room", label: "房間" },
];

/** how a widget's card looks: its own design (auto), frosted glass, solid, tinted, or no card at all */
export type Look = "auto" | "glass" | "solid" | "tint" | "clear";

export interface BodyProps {
  size: SizeKey;
  opts: WidgetOpts;
  /** the chosen look: a widget with its own picture (weather sky, artwork) draws it only in "auto" */
  look?: Look;
  /** this instance's key (widgets that keep their own data: habits, cards…); absent in the gallery preview */
  wkey?: WidgetKey;
}

/** every widget has this option (added to its own) */
export const LOOK_OPTION: WidgetOption = {
  key: "look",
  label: "外觀",
  choices: [
    { value: "auto", label: "預設" },
    { value: "solid", label: "深色" },
    { value: "tint", label: "主色" },
    { value: "clear", label: "透明" },
  ],
  initial: "auto",
};

export interface WidgetDef {
  id: WidgetId;
  name: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  category: WidgetCategory;
  /** the sizes this widget comes in, and the one it starts with */
  sizes: SizeKey[];
  initial: SizeKey;
  options?: WidgetOption[];
  Body: React.ComponentType<BodyProps>;
  /** a tap on the widget (not in edit mode): open what it shows — its panel, its settings */
  open?: () => void;
  /** its own colour (rings, highlights, glyph); the accent if not set */
  tint?: string;
}

/** The size a widget is shown at (the chosen one if it still offers it). */
export const sizeOf = (def: WidgetDef, chosen?: SizeKey): SizeKey => (chosen && def.sizes.includes(chosen) ? chosen : def.initial);

/** An option's value, falling back to its default. */
export const optionsOf = (def: WidgetDef): WidgetOption[] => [...(def.options ?? []), LOOK_OPTION];
export const optOf = (def: WidgetDef, opts: WidgetOpts | undefined, key: string) => opts?.[key] ?? optionsOf(def).find((o) => o.key === key)?.initial ?? "";

/** The label at the top of every widget (iOS: small, quiet, with the app's glyph). */
export function Caption({ icon: Icon, children, className }: { icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-1.5 text-xs font-medium text-muted-foreground", className)}>
      {Icon && <Icon className="size-3.5 shrink-0" aria-hidden />}
      <span className="truncate">{children}</span>
    </p>
  );
}

export const ON_OFF = [
  { value: "on", label: "開" },
  { value: "off", label: "關" },
];
