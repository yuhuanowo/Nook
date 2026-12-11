"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Phase = "focus" | "short" | "long";
export type TimerStatus = "idle" | "running" | "paused";

export interface CompletedSession {
  phase: Phase;
  startedAt: number;
  endedAt: number;
  /** actual focused ms (excludes pauses) */
  durationMs: number;
  taskId?: string;
  subjectId?: string;
  roomId?: string;
}

export interface TimerState {
  phase: Phase;
  minutes: Record<Phase, number>;
  roundsBeforeLong: number;
  /** focus sessions completed in the current cycle */
  round: number;
  status: TimerStatus;
  /** epoch ms when the running phase ends — the ONLY source of truth while running */
  endsAt: number | null;
  /** ms left when idle/paused */
  remainingMs: number;
  /** epoch ms the current phase was first started */
  startedAt: number | null;
  /** accumulated running ms of the current phase (for pause-aware stats) */
  elapsedBeforePauseMs: number;
  runningSince: number | null;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  taskId?: string;
  subjectId?: string;
  /** set when following a shared room timer — local controls are then disabled */
  roomId?: string;

  start: () => void;
  pause: () => void;
  reset: () => void;
  skip: () => void;
  setPhase: (p: Phase) => void;
  configure: (c: Partial<Pick<TimerState, "minutes" | "roundsBeforeLong" | "autoStartBreaks" | "autoStartFocus">>) => void;
  linkTask: (taskId?: string, subjectId?: string) => void;
  /** follow an authoritative timer (rooms). Pass null to leave. */
  syncTo: (s: { roomId: string; phase: Phase; endsAt: number | null; remainingMs: number } | null) => void;
  /** internal: called by the ticker when endsAt passes */
  _complete: () => void;
}

/* ---------- completion events (stats, chime, notifications subscribe) ---------- */
type Listener = (s: CompletedSession, next: Phase) => void;
const listeners = new Set<Listener>();
export const timerEvents = {
  onComplete(l: Listener) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

const ms = (min: number) => Math.round(min * 60_000);

export const useTimer = create<TimerState>()(
  persist(
    (set, get) => ({
      phase: "focus",
      minutes: { focus: 25, short: 5, long: 15 },
      roundsBeforeLong: 4,
      round: 0,
      status: "idle",
      endsAt: null,
      remainingMs: ms(25),
      startedAt: null,
      elapsedBeforePauseMs: 0,
      runningSince: null,
      autoStartBreaks: true,
      autoStartFocus: false,

      start: () => {
        const s = get();
        if (s.status === "running" || s.roomId) return;
        const now = Date.now();
        set({
          status: "running",
          endsAt: now + s.remainingMs,
          startedAt: s.startedAt ?? now,
          runningSince: now,
        });
      },
      pause: () => {
        const s = get();
        if (s.status !== "running" || s.roomId || !s.endsAt) return;
        const now = Date.now();
        set({
          status: "paused",
          remainingMs: Math.max(0, s.endsAt - now),
          endsAt: null,
          elapsedBeforePauseMs: s.elapsedBeforePauseMs + (now - (s.runningSince ?? now)),
          runningSince: null,
        });
      },
      reset: () => {
        const s = get();
        if (s.roomId) return;
        set(fresh(s.phase, s.minutes));
      },
      skip: () => {
        const s = get();
        if (s.roomId) return;
        set({ ...fresh(nextPhase(s), s.minutes), round: advanceRound(s) });
      },
      setPhase: (p) => {
        const s = get();
        if (s.roomId) return;
        set(fresh(p, s.minutes));
      },
      configure: (c) => {
        const s = get();
        const minutes = c.minutes ?? s.minutes;
        set({ ...c, minutes, ...(s.status === "idle" ? { remainingMs: ms(minutes[s.phase]) } : {}) });
      },
      linkTask: (taskId, subjectId) => set({ taskId, subjectId }),
      syncTo: (r) => {
        if (!r) return set({ roomId: undefined, ...fresh(get().phase, get().minutes) });
        set({
          roomId: r.roomId,
          phase: r.phase,
          endsAt: r.endsAt,
          remainingMs: r.remainingMs,
          // a room timer that hasn't started (full length left) is idle, not paused — the button says 開始
          status: r.endsAt ? "running" : r.remainingMs >= ms(get().minutes[r.phase]) ? "idle" : "paused",
          runningSince: r.endsAt ? Date.now() : null,
        });
      },
      _complete: () => {
        const s = get();
        if (s.status !== "running" || !s.endsAt) return;
        const endedAt = s.endsAt;
        const durationMs = s.elapsedBeforePauseMs + (endedAt - (s.runningSince ?? endedAt));
        const session: CompletedSession = {
          phase: s.phase,
          startedAt: s.startedAt ?? endedAt - durationMs,
          endedAt,
          durationMs,
          taskId: s.taskId,
          subjectId: s.subjectId,
          roomId: s.roomId,
        };
        const next = nextPhase(s);
        const round = advanceRound(s);
        const auto = next === "focus" ? s.autoStartFocus : s.autoStartBreaks;
        if (s.roomId) {
          // room server will push the next phase via syncTo
          set({ status: "paused", endsAt: null, remainingMs: 0 });
        } else {
          const base = { ...fresh(next, s.minutes), round };
          const now = Date.now();
          set(auto ? { ...base, status: "running", endsAt: now + base.remainingMs, startedAt: now, runningSince: now } : base);
        }
        for (const l of listeners) l(session, next);
      },
    }),
    {
      name: "nook-timer",
      version: 1,
      // older saves (no version yet) keep what still fits; missing fields come from the defaults
      migrate: (old) => old as never,
      partialize: (s) => {
        // functions are dropped automatically; roomId is never restored
        const { roomId: _r, ...rest } = s;
        return rest;
      },
    },
  ),
);

function fresh(phase: Phase, minutes: Record<Phase, number>) {
  return {
    phase,
    status: "idle" as const,
    endsAt: null,
    remainingMs: ms(minutes[phase]),
    startedAt: null,
    elapsedBeforePauseMs: 0,
    runningSince: null,
  };
}

export function nextPhase(s: Pick<TimerState, "phase" | "round" | "roundsBeforeLong">): Phase {
  if (s.phase !== "focus") return "focus";
  return s.round + 1 >= s.roundsBeforeLong ? "long" : "short";
}

function advanceRound(s: Pick<TimerState, "phase" | "round" | "roundsBeforeLong">) {
  if (s.phase !== "focus") return s.round;
  const r = s.round + 1;
  return r >= s.roundsBeforeLong ? 0 : r;
}

/**
 * Single global ticker: mount once (in the app shell). Derives completion from
 * endsAt, so throttled background tabs still complete correctly on wake.
 */
export function useTimerTicker() {
  useEffect(() => {
    const tick = () => {
      const s = useTimer.getState();
      if (s.status === "running" && s.endsAt && Date.now() >= s.endsAt) s._complete();
    };
    const id = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    tick();
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
}

/** Remaining ms, re-rendering ~4×/s while running. */
export function useRemainingMs() {
  const status = useTimer((s) => s.status);
  const endsAt = useTimer((s) => s.endsAt);
  const remaining = useTimer((s) => s.remainingMs);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== "running") return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [status]);
  return status === "running" && endsAt ? Math.max(0, endsAt - now) : remaining;
}

export const formatMs = (msLeft: number) => {
  const total = Math.ceil(msLeft / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};
