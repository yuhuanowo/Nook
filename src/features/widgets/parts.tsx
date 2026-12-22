"use client";

import type { useTranslations } from "next-intl";
import { cn } from "@yuhuanowo/yunui";
import type { SizeKey, WidgetId, WidgetKey, WidgetOpts } from "./store";
import type { Size } from "./grid";
import type { DefaultPlace } from "@/engines/bridge/derive";

/** the widgets catalogue as a translator: inside a component, `useTranslations("widgets")`; a label function takes it */
export type WT = ReturnType<typeof useTranslations<"widgets">>;

export const SIZES: Record<SizeKey, Size> = {
  s: { w: 1, h: 1 },
  m: { w: 2, h: 1 },
  l: { w: 2, h: 2 },
};

/** catalogue keys for the weekdays, by JS day number (0 = Sunday) */
export const WEEK_KEYS = ["d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const;

/** a default place's name: its catalogue city, translated, or the time zone's own name (a proper name, shown as it is) */
export function defaultPlaceName(t: WT, p: DefaultPlace): string {
  // the city ids are the catalogue keys (see DefaultPlace); the template is typed as a plain string here
  return p.city ? t(`cities.${p.city}` as Parameters<WT>[0]) : p.zone;
}

/** a duration in words: "45 分" · "2 小時" · "5 小時 20 分" (rounded to the minute) */
export function durationText(t: WT, minutes: number): string {
  const r = Math.round(minutes);
  if (r < 60) return t("duration.min", { n: String(r) });
  return r % 60 ? t("duration.hourMin", { h: String(Math.floor(r / 60)), m: String(r % 60) }) : t("duration.hour", { h: String(r / 60) });
}

/** A widget's own setting (iOS "Edit Widget"): pick one of a few values. */
export interface WidgetOption {
  key: string;
  label: (t: WT) => string;
  choices: { value: string; label: (t: WT) => string }[];
  initial: string;
  /** a setting that isn't this widget's own (the daily goal): the menu reads and writes it there */
  shared?: { get: () => string; set: (v: string) => void };
}

export type WidgetCategory = "time" | "study" | "room";
export const CATEGORIES: { value: WidgetCategory }[] = [{ value: "time" }, { value: "study" }, { value: "room" }];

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
const LOOK_OPTION: WidgetOption = {
  key: "look",
  label: (t) => t("options.look"),
  choices: [
    { value: "auto", label: (t) => t("choices.auto") },
    { value: "solid", label: (t) => t("choices.solid") },
    { value: "tint", label: (t) => t("choices.tint") },
    { value: "clear", label: (t) => t("choices.clear") },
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
export const optOf = (def: WidgetDef, opts: WidgetOpts | undefined, key: string) => {
  const o = optionsOf(def).find((x) => x.key === key);
  return o?.shared ? o.shared.get() : (opts?.[key] ?? o?.initial ?? "");
};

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
  { value: "on", label: (t: WT) => t("choices.on") },
  { value: "off", label: (t: WT) => t("choices.off") },
];
