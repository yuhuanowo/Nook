"use client";

import { toast } from "sonner";
import { unlockAudio } from "@/engines/audio/graph";
import { useBridge } from "@/engines/bridge/store";
import type { Mix } from "@/engines/bridge/types";
import { BUILTIN_PRESETS, shareUrl, type Preset } from "./sounds";

/**
 * Must be called synchronously from a user gesture (click / keydown):
 * `unlockAudio()` is invoked before anything is awaited so iOS accepts it.
 */
export function setSound(on: boolean) {
  if (on) void Promise.resolve(unlockAudio()).catch(() => toast.error("無法啟動音訊，請再點一次"));
  useBridge.getState().setSoundOn(on);
}

export function toggleSound() {
  setSound(!useBridge.getState().soundOn);
}

export function applyMix(mix: Mix, name?: string) {
  const b = useBridge.getState();
  b.setMix({ ...mix });
  if (!b.soundOn) setSound(true);
  if (name) toast.success(`已切換到「${name}」`);
}

export function applyPreset(p: Preset) {
  applyMix(p.mix, p.name);
}

export const presetById = (id: string) => BUILTIN_PRESETS.find((p) => p.id === id);

export async function copyShareLink() {
  const mix = useBridge.getState().mix;
  const url = shareUrl(mix);
  try {
    await navigator.clipboard.writeText(url);
    toast.success("已複製混音連結");
  } catch {
    toast.message("複製失敗，請手動複製", { description: url });
  }
}
