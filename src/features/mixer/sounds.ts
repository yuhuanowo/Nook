import {
  AudioLines,
  Bird,
  BookOpen,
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

export const SOUND_META: Record<SoundId, { name: string; icon: LucideIcon }> = {
  rain: { name: "雨聲", icon: CloudRain },
  thunder: { name: "雷聲", icon: CloudLightning },
  fire: { name: "營火", icon: Flame },
  waves: { name: "海浪", icon: Waves },
  wind: { name: "風聲", icon: Wind },
  stream: { name: "溪流", icon: Droplets },
  birds: { name: "鳥鳴", icon: Bird },
  crickets: { name: "蟲鳴", icon: Bug },
  cafe: { name: "咖啡廳", icon: Coffee },
  keyboard: { name: "鍵盤", icon: Keyboard },
  pages: { name: "翻書", icon: BookOpen },
  white: { name: "白噪音", icon: Radio },
  pink: { name: "粉紅噪音", icon: AudioLines },
  brown: { name: "棕噪音", icon: Waypoints },
};

export interface Preset {
  id: string;
  name: string;
  mix: Mix;
  custom?: boolean;
}

export const BUILTIN_PRESETS: Preset[] = [
  { id: "rainy-study", name: "雨夜書房", mix: { rain: 0.6, thunder: 0.15, pages: 0.15, fire: 0.15 } },
  { id: "cafe", name: "咖啡廳", mix: { cafe: 0.6, rain: 0.15, keyboard: 0.15 } },
  { id: "beach", name: "海邊", mix: { waves: 0.65, wind: 0.2, birds: 0.2 } },
  { id: "campfire", name: "營火", mix: { fire: 0.65, crickets: 0.35, wind: 0.1 } },
  { id: "noise", name: "純白噪", mix: { white: 0.4, brown: 0.3 } },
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
