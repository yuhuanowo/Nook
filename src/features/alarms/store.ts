"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uuid } from "@/lib/uuid";
import type { AlarmLike } from "./due";

/** 鬧鐘 rings full-screen until you stop it; 提醒 is a notice and one chime. */
export interface Alarm extends AlarmLike {
  kind: "alarm" | "reminder";
  label: string;
}

export interface Pin {
  id: string;
  text: string;
}

/** A plain countdown that shows under the clock (separate from the pomodoro). */
export interface Countdown {
  /** running: when it ends */
  endsAt: number | null;
  /** paused: ms left */
  left: number | null;
  total: number;
}

export interface Ringing {
  id: string;
  label: string;
  kind: Alarm["kind"] | "countdown";
  at: number;
  /** it came due while the page was closed */
  missed: boolean;
}

interface AlarmState {
  alarms: Alarm[];
  pins: Pin[];
  countdown: Countdown | null;
  /** the last moment the ticker looked; alarms between this and now still fire */
  checkedAt: number;
  /** what's going off right now (not persisted) */
  ringing: Ringing[];
  addAlarm: (a: Omit<Alarm, "id" | "armedAt" | "on">) => void;
  updateAlarm: (id: string, patch: Partial<Omit<Alarm, "id">>) => void;
  removeAlarm: (id: string) => void;
  addPin: (text: string) => void;
  removePin: (id: string) => void;
  editPin: (id: string, text: string) => void;
  startCountdown: (minutes: number) => void;
  pauseCountdown: () => void;
  /** add minutes to the running (or paused) countdown */
  extendCountdown: (minutes: number) => void;
  resumeCountdown: () => void;
  clearCountdown: () => void;
  ring: (r: Ringing) => void;
  dismiss: (id?: string) => void;
  snooze: (id: string, minutes: number) => void;
}

export const useAlarms = create<AlarmState>()(
  persist(
    (set, get) => ({
      alarms: [],
      pins: [],
      countdown: null,
      checkedAt: Date.now(),
      ringing: [],
      addAlarm: (a) => set({ alarms: [...get().alarms, { ...a, id: uuid(), on: true, armedAt: Date.now() }] }),
      updateAlarm: (id, patch) =>
        set({
          alarms: get().alarms.map((a) => (a.id !== id ? a : { ...a, ...patch, ...(patch.on || patch.time || patch.days ? { armedAt: Date.now() } : {}) })),
        }),
      removeAlarm: (id) => set({ alarms: get().alarms.filter((a) => a.id !== id), ringing: get().ringing.filter((r) => r.id !== id) }),
      addPin: (text) => {
        const t = text.trim().slice(0, 140);
        if (t) set({ pins: [...get().pins, { id: uuid(), text: t }].slice(-5) });
      },
      removePin: (id) => set({ pins: get().pins.filter((p) => p.id !== id) }),
      editPin: (id, text) => {
        const t = text.trim().slice(0, 140);
        set({ pins: t ? get().pins.map((p) => (p.id === id ? { ...p, text: t } : p)) : get().pins.filter((p) => p.id !== id) });
      },
      startCountdown: (minutes) => {
        const total = Math.round(minutes * 60_000);
        set({ countdown: { endsAt: Date.now() + total, left: null, total } });
      },
      pauseCountdown: () => {
        const c = get().countdown;
        if (c?.endsAt) set({ countdown: { ...c, endsAt: null, left: Math.max(0, c.endsAt - Date.now()) } });
      },
      extendCountdown: (minutes) => {
        const c = get().countdown;
        if (!c) return;
        const add = Math.round(minutes * 60_000);
        set({ countdown: { total: c.total + add, endsAt: c.endsAt ? c.endsAt + add : null, left: c.left !== null ? c.left + add : null } });
      },
      resumeCountdown: () => {
        const c = get().countdown;
        if (c && c.left !== null) set({ countdown: { ...c, endsAt: Date.now() + c.left, left: null } });
      },
      clearCountdown: () => set({ countdown: null, ringing: get().ringing.filter((r) => r.kind !== "countdown") }),
      ring: (r) => set({ ringing: [...get().ringing.filter((x) => x.id !== r.id), r] }),
      dismiss: (id) => set({ ringing: id ? get().ringing.filter((r) => r.id !== id) : [] }),
      snooze: (id, minutes) => {
        const r = get().ringing.find((x) => x.id === id);
        set({ ringing: get().ringing.filter((x) => x.id !== id) });
        if (!r) return;
        // a snooze is a one-off alarm of its own, removed once it has rung
        const t = new Date(Date.now() + minutes * 60_000);
        const time = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
        set({
          alarms: [...get().alarms, { id: `snooze-${uuid()}`, kind: "alarm", label: r.label, time, days: [], on: true, armedAt: Date.now() }],
        });
      },
    }),
    {
      name: "nook-alarms",
      version: 1,
      // older saves (no version yet) keep what still fits; missing fields come from the defaults
      migrate: (old) => old as never,
      partialize: (s) => ({ alarms: s.alarms, pins: s.pins, countdown: s.countdown, checkedAt: s.checkedAt }),
    },
  ),
);
