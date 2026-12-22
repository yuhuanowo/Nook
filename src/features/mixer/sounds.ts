import {
  AudioLines,
  Bird,
  BookOpen,
  Building2,
  Clock,
  Fan,
  Library,
  Pencil,
  TrainFront,
  Bug,
  CloudLightning,
  CloudRain,
  Coffee,
  Droplets,
  Flame,
  Keyboard,
  Radio,
  Waves,
  Wind,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import type { Mix, SoundId } from "@/engines/bridge/types";
import { tr } from "@/i18n/translator";
import type { useTranslations } from "next-intl";

/** the mixer catalogue as a translator (inside a component: `useTranslations("mixer")`) */
type MixerT = ReturnType<typeof useTranslations<"mixer">>;

/** a sound's name in the room's language (for components, pass the translator; plain modules use the default) */
export const soundName = (t: MixerT, id: SoundId) => t(`sounds.${id}`);
/** the ids of the built-in presets (their names are in the catalogue: presets.<id>) */
type BuiltinPresetId = "rainy-study" | "cafe" | "library" | "night-train" | "beach" | "campfire" | "noise";
/** a built-in preset's name, or the name the user gave a custom preset */
export const presetName = (p: Preset) => (p.custom ? p.name : tr("mixer")(`presets.${p.id as BuiltinPresetId}`));

export const SOUND_META: Record<SoundId, { icon: LucideIcon }> = {
  rain: { icon: CloudRain },
  thunder: { icon: CloudLightning },
  fire: { icon: Flame },
  waves: { icon: Waves },
  wind: { icon: Wind },
  stream: { icon: Droplets },
  birds: { icon: Bird },
  crickets: { icon: Bug },
  cafe: { icon: Coffee },
  keyboard: { icon: Keyboard },
  pages: { icon: BookOpen },
  pencil: { icon: Pencil },
  clock: { icon: Clock },
  library: { icon: Library },
  city: { icon: Building2 },
  train: { icon: TrainFront },
  fan: { icon: Fan },
  white: { icon: Radio },
  pink: { icon: AudioLines },
  brown: { icon: Waypoints },
};

export interface Preset {
  id: string;
  name: string;
  mix: Mix;
  custom?: boolean;
}

export const BUILTIN_PRESETS: Preset[] = [
  { id: "rainy-study", name: "", mix: { rain: 0.6, thunder: 0.15, pages: 0.15, fire: 0.15 } },
  { id: "cafe", name: "", mix: { cafe: 0.6, rain: 0.15, keyboard: 0.15 } },
  { id: "library", name: "", mix: { library: 0.55, pencil: 0.35, pages: 0.2, clock: 0.1 } },
  { id: "night-train", name: "", mix: { train: 0.55, rain: 0.25, wind: 0.1 } },
  { id: "beach", name: "", mix: { waves: 0.65, wind: 0.2, birds: 0.2 } },
  { id: "campfire", name: "", mix: { fire: 0.65, crickets: 0.35, wind: 0.1 } },
  { id: "noise", name: "", mix: { white: 0.4, brown: 0.3 } },
];

/** `?mix=rain-55_fire-20` — id and percent, underscore separated. */
export function encodeMix(mix: Mix): string {
  return (Object.entries(mix) as [SoundId, number][])
    .filter(([id, v]) => Object.hasOwn(SOUND_META, id) && v > 0.005)
    .map(([id, v]) => `${id}-${Math.round(v * 100)}`)
    .join("_");
}

export function decodeMix(raw: string): Mix | null {
  const mix: Mix = {};
  for (const part of raw.split("_")) {
    const [id, pct] = part.split("-");
    const n = Number(pct);
    if (Object.hasOwn(SOUND_META, id) && Number.isFinite(n)) mix[id as SoundId] = Math.min(1, Math.max(0, n / 100));
  }
  return Object.keys(mix).length ? mix : null;
}

export function shareUrl(mix: Mix) {
  const u = new URL(window.location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("mix", encodeMix(mix));
  return u.toString();
}
