"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Mix } from "@/engines/bridge/types";
import type { Preset } from "./sounds";

interface PresetsState {
  custom: Preset[];
  save: (name: string, mix: Mix) => void;
  remove: (id: string) => void;
}

/** Custom presets live in localStorage for now (sync later). */
export const usePresets = create<PresetsState>()(
  persist(
    (set) => ({
      custom: [],
      save: (name, mix) =>
        set((s) => ({
          custom: [...s.custom, { id: `c-${Date.now().toString(36)}`, name, mix: { ...mix }, custom: true }],
        })),
      remove: (id) => set((s) => ({ custom: s.custom.filter((p) => p.id !== id) })),
    }),
    { name: "nook-mixer-presets", version: 1 },
  ),
);
