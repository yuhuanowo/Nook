"use client";

import { toast } from "@yuhuanowo/yunui";
import { unlockAudio } from "@/engines/audio/graph";
import { useBridge } from "@/engines/bridge/store";
import { useRoomPrefs } from "@/features/room/store";
import type { Mix } from "@/engines/bridge/types";
import { tr } from "@/i18n/translator";
import { presetName, type Preset } from "./sounds";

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
