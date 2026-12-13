"use client";

import { toast } from "@yuhuanowo/yunui";
import { unlockAudio } from "@/engines/audio/graph";
import { useBridge } from "@/engines/bridge/store";
import { useRoomPrefs } from "@/features/room/store";
import type { Mix } from "@/engines/bridge/types";
import { tr } from "@/i18n/translator";
import { BUILTIN_PRESETS, presetName, shareUrl, type Preset } from "./sounds";

/**
 * Must be called synchronously from a user gesture (click / keydown):
 * `unlockAudio()` is invoked before anything is awaited so iOS accepts it.
 */
export function setSound(on: boolean) {
  if (on) void Promise.resolve(unlockAudio()).catch(() => toast.error(tr("mixer")("audioFail")));
  useBridge.getState().setSoundOn(on);
  useRoomPrefs.getState().set({ sound: on });
}

export function toggleSound() {
  setSound(!useBridge.getState().soundOn);
}

export function applyMix(mix: Mix, name?: string) {
  const b = useBridge.getState();
  b.setMix({ ...mix });
  if (!b.soundOn) setSound(true);
  if (name) toast.success(tr("mixer")("switched", { name }));
}

export function applyPreset(p: Preset) {
  applyMix(p.mix, presetName(p));
}

export const presetById = (id: string) => BUILTIN_PRESETS.find((p) => p.id === id);

export async function copyShareLink() {
  const mix = useBridge.getState().mix;
  const url = shareUrl(mix);
  try {
    await navigator.clipboard.writeText(url);
    toast.success(tr("mixer")("copied"));
  } catch {
    toast.info(tr("mixer")("copyFailed"), url);
  }
}
