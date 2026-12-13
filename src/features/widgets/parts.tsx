"use client";

import type { useTranslations } from "next-intl";
import { cn } from "@yuhuanowo/yunui";
import type { SizeKey, WidgetId, WidgetKey, WidgetOpts } from "./store";
import type { Size } from "./grid";
import type { CityId } from "./w-time";

/** the widgets catalogue as a translator: inside a component, `useTranslations("widgets")`; a label function takes it */
export type WT = ReturnType<typeof useTranslations<"widgets">>;

export const SIZES: Record<SizeKey, Size> = {
  s: { w: 1, h: 1 },
  m: { w: 2, h: 1 },
  l: { w: 2, h: 2 },
};

/** catalogue keys for the weekdays, by JS day number (0 = Sunday) */
export const WEEK_KEYS = ["d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const;

// the guessed place (the bridge's time-zone table names it in Chinese) as a catalogue city, so English reads Taipei
// i18n: keep-block
const GUESSED_CITY: Record<string, CityId> = {
  台北: "taipei",
  東京: "tokyo",
  首爾: "seoul",
  上海: "shanghai",
  香港: "hongkong",
  澳門: "macau",
  新加坡: "singapore",
  吉隆坡: "kualalumpur",
  曼谷: "bangkok",
  馬尼拉: "manila",
  新德里: "delhi",
  倫敦: "london",
  巴黎: "paris",
  柏林: "berlin",
  紐約: "newyork",
  芝加哥: "chicago",
  丹佛: "denver",
  洛杉磯: "losangeles",
  溫哥華: "vancouver",
  多倫多: "toronto",
  雪梨: "sydney",
  墨爾本: "melbourne",
  奧克蘭: "auckland",
  中壢: "zhongli",
};

/** a place name for display: a guessed city is translated, anything else (a searched or located name) is shown as it is */
export function placeText(t: WT, name: string, guessed: boolean): string {
  const id = guessed ? GUESSED_CITY[name] : undefined;
  return id ? t(`cities.${id}`) : name;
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
export const LOOK_OPTION: WidgetOption = {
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
  { value: "on", label: (t: WT) => t("choices.on") },
  { value: "off", label: (t: WT) => t("choices.off") },
];
