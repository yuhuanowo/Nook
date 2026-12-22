"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { studyDay } from "@/lib/db/types";

export type Phase = "focus" | "short" | "long";
type TimerStatus = "idle" | "running" | "paused";

export type TimerMode = "pomodoro" | "stopwatch";

interface CompletedSession {
  phase: Phase;
  startedAt: number;
  endedAt: number;
  /** actual focused ms (excludes pauses) */
  durationMs: number;
  /** a timed focus phase that ran to its end; time from a phase stopped midway or a stopwatch counts, but is no pomodoro */
  pomodoro: boolean;
  taskId?: string;
  subjectId?: string;
  roomId?: string;
  /** times the page was left (hidden) during this focus, and for how long in all */
  leaves?: number;
  awayMs?: number;
}

/** Less than this of a focus phase stopped midway is not kept (a start pressed by mistake). */
export const MIN_RECORDED_MS = 60_000;

interface TimerState {
  phase: Phase;
  minutes: Record<Phase, number>;
  roundsBeforeLong: number;
  /** focus sessions completed in the current cycle */
  round: number;
  status: TimerStatus;
  /** pomodoro: phases count down; stopwatch: one focus that counts up until it is stopped */
  mode: TimerMode;
  /** epoch ms when the running phase ends — the ONLY source of truth while running (null for a stopwatch) */
  endsAt: number | null;
  /** ms left when idle/paused */
  remainingMs: number;
  /** epoch ms the current phase was first started */
  startedAt: number | null;
  /** accumulated running ms of the current phase (for pause-aware stats) */
  elapsedBeforePauseMs: number;
  runningSince: number | null;
  /** when it was paused (null while running or idle): resuming on a later study day splits the focus there */
  pausedAt?: number | null;
  /** this focus is the rest of one split at a study day's turn: when it completes it isn't a whole pomodoro */
  carried?: boolean;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  taskId?: string;
  subjectId?: string;
  /** the study room this is happening in (tags what is recorded); everyone's timer is their own */
  roomId?: string;
  /** this focus: how often the page was left, and for how long in all (YPT's 離開次數) */
  leaves: number;
  awayMs: number;

  start: () => void;
  /** pause now, or as of an earlier moment `at` (a phone that slept through the moment it should have paused) */
  pause: (at?: number) => void;
  reset: () => void;
  /** End a stopwatch at an earlier moment (the last sign of someone there), keeping only the time up to it. */
  stopAt: (at: number) => void;
  skip: () => void;
  setPhase: (p: Phase) => void;
  /**
   * Join a group focus (一起開始): what is running now is kept, and a countdown focus starts that ends at `endsAt`
   * (local time), with everyone else's. Joined more than a minute after it began, what is left isn't a whole pomodoro.
   */
  startUntil: (endsAt: number, minutes: number) => void;
  configure: (c: Partial<Pick<TimerState, "minutes" | "roundsBeforeLong" | "autoStartBreaks" | "autoStartFocus" | "mode">>) => void;
  linkTask: (taskId?: string, subjectId?: string) => void;
  /** in a study room (its code) or not: only tags what is recorded */
  setRoom: (roomId: string | null) => void;
  /** the page was hidden this long during a focus (counted on its return) */
  noteAway: (ms: number) => void;
  /** internal: called by the ticker when endsAt passes */
  _complete: () => void;
}

/* ---------- events ---------- */
// onComplete: a phase ran to its end (the chime, the celebration, notifications).
// onRecord: focused time to keep — a completed phase, and also a focus stopped, skipped or switched away from
// midway, or a stopwatch stopped (YPT counts every minute studied, not only whole pomodoros).
type Listener = (s: CompletedSession, next: Phase) => void;
type RecordListener = (s: CompletedSession) => void;
const listeners = new Set<Listener>();
const recorders = new Set<RecordListener>();
export const timerEvents = {
  onComplete(l: Listener) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  onRecord(l: RecordListener) {
    recorders.add(l);
    return () => void recorders.delete(l);
  },
};

/** Focused ms so far in the current phase (pauses excluded). */
export const focusedMs = (s: Pick<TimerState, "elapsedBeforePauseMs" | "runningSince" | "status">, now = Date.now()) =>
  s.elapsedBeforePauseMs + (s.status === "running" && s.runningSince ? now - s.runningSince : 0);

/** The focus so far, kept when it is stopped midway (none for a break, or for under a minute). */
function partial(s: TimerState, now: number): CompletedSession | null {
  if (s.phase !== "focus" || !s.startedAt) return null;
  const durationMs = focusedMs(s, now);
  if (durationMs < MIN_RECORDED_MS) return null;
  // a paused focus ended when it was paused, not when it was given up (the next morning, say)
  const endedAt = s.status === "paused" && s.pausedAt ? Math.min(now, s.pausedAt) : now;
  return { phase: "focus", startedAt: s.startedAt, endedAt, durationMs, pomodoro: false, taskId: s.taskId, subjectId: s.subjectId, roomId: s.roomId, leaves: s.leaves, awayMs: s.awayMs };
}
const record = (session: CompletedSession | null) => {
  if (session) for (const r of recorders) r(session);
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
      mode: "pomodoro",
      endsAt: null,
      remainingMs: ms(25),
      startedAt: null,
      elapsedBeforePauseMs: 0,
      runningSince: null,
      leaves: 0,
      awayMs: 0,
      autoStartBreaks: true,
      autoStartFocus: false,

      start: () => {
        const s = get();
        if (s.status === "running") return;
        const now = Date.now();
        // paused one study day and resumed on another: what was done belongs to that day — keep it there, and go on
        // as a new focus today (a countdown carries on from where it was; a stopwatch starts again)
        if (s.status === "paused" && s.pausedAt && studyDay(s.pausedAt) !== studyDay(now)) {
          record(partial(s, s.pausedAt));
          set({
            status: "running",
            endsAt: s.mode === "stopwatch" ? null : now + s.remainingMs,
            startedAt: now,
            runningSince: now,
            elapsedBeforePauseMs: 0,
            pausedAt: null,
            carried: true,
            leaves: 0,
            awayMs: 0,
          });
          return;
        }
        set({
          status: "running",
          endsAt: s.mode === "stopwatch" ? null : now + s.remainingMs,
          startedAt: s.startedAt ?? now,
          runningSince: now,
          pausedAt: null,
        });
      },
      pause: (at) => {
        const s = get();
        if (s.status !== "running" || (!s.endsAt && s.mode !== "stopwatch")) return;
        const now = Math.min(Date.now(), Math.max(at ?? Date.now(), s.runningSince ?? 0));
        set({
          status: "paused",
          remainingMs: s.endsAt ? Math.max(0, s.endsAt - now) : 0,
          endsAt: null,
          elapsedBeforePauseMs: s.elapsedBeforePauseMs + (now - (s.runningSince ?? now)),
          runningSince: null,
          pausedAt: now,
        });
      },
      // stopping midway keeps the time already focused (a stopwatch is stopped this way)
      reset: () => {
        const s = get();
        record(partial(s, Date.now()));
        set(fresh(s.phase, s.minutes));
      },
      stopAt: (at) => {
        const s = get();
        if (s.mode !== "stopwatch" || s.status === "idle" || !s.startedAt) return;
        const now = Date.now();
        const end = Math.max(s.startedAt, Math.min(at, now, s.status === "paused" && s.pausedAt ? s.pausedAt : now));
        // what ran before the last pause counts whole; the running stretch only up to `end`
        const durationMs = s.elapsedBeforePauseMs + (s.status === "running" && s.runningSince ? Math.max(0, end - s.runningSince) : 0);
        if (durationMs >= MIN_RECORDED_MS)
          record({ phase: "focus", startedAt: s.startedAt, endedAt: end, durationMs, pomodoro: false, taskId: s.taskId, subjectId: s.subjectId, roomId: s.roomId, leaves: s.leaves, awayMs: s.awayMs });
        set(fresh(s.phase, s.minutes));
      },
      skip: () => {
        const s = get();
        if (s.mode === "stopwatch") return;
        record(partial(s, Date.now()));
        set({ ...fresh(nextPhase(s), s.minutes), round: advanceRound(s) });
      },
      setPhase: (p) => {
        const s = get();
        if (s.mode === "stopwatch") return;
        record(partial(s, Date.now()));
        set(fresh(p, s.minutes));
      },
      startUntil: (endsAt, minutes) => {
        const s = get();
        const now = Date.now();
        if (endsAt - now < 30_000) return; // nearly over: nothing worth starting
        record(partial(s, now));
        set({
          ...fresh("focus", s.minutes),
          mode: "pomodoro",
          status: "running",
          endsAt,
          remainingMs: endsAt - now,
          startedAt: now,
          runningSince: now,
          carried: endsAt - now < ms(minutes) - 60_000,
        });
      },
      configure: (c) => {
        const s = get();
        const minutes = c.minutes ?? s.minutes;
        // switching between pomodoro and stopwatch ends what was running (keeping its time) and starts afresh on focus
        if (c.mode && c.mode !== s.mode) {
          record(partial(s, Date.now()));
          set({ ...c, minutes, ...fresh("focus", minutes), round: 0 });
          return;
        }
        set({ ...c, minutes, ...(s.status === "idle" ? { remainingMs: ms(minutes[s.phase]) } : {}) });
      },
      // switching what a focus is for midway: the stretch so far is kept for the old subject/task, and the clock
      // goes on for the new one (a countdown keeps its end; per-subject time stays right)
      linkTask: (taskId, subjectId) => {
        const s = get();
        if (s.taskId === taskId && s.subjectId === subjectId) return;
        const now = Date.now();
        const before = partial(s, now);
        if (before && s.status !== "idle") {
          record(before);
          set({ taskId, subjectId, startedAt: now, elapsedBeforePauseMs: 0, runningSince: s.status === "running" ? now : null, pausedAt: s.status === "paused" ? now : null, leaves: 0, awayMs: 0 });
          return;
        }
        set({ taskId, subjectId });
      },
      setRoom: (roomId) => set({ roomId: roomId ?? undefined }),
      noteAway: (away) => {
        const s = get();
        if (s.phase !== "focus" || s.status === "idle" || away <= 0) return;
        set({ leaves: s.leaves + 1, awayMs: s.awayMs + Math.round(away) });
      },
      _complete: () => {
        const s = get();
        if (s.status !== "running" || !s.endsAt) return;
        // another tab ended this phase a moment ago and has recorded it: take its state instead of recording twice
        if (movedOnElsewhere(s.endsAt)) return void useTimer.persist.rehydrate();
        const endedAt = s.endsAt;
        const durationMs = s.elapsedBeforePauseMs + (endedAt - (s.runningSince ?? endedAt));
        const session: CompletedSession = {
          phase: s.phase,
          startedAt: s.startedAt ?? endedAt - durationMs,
          endedAt,
          durationMs,
          pomodoro: s.phase === "focus" && !s.carried,
          taskId: s.taskId,
          subjectId: s.subjectId,
          roomId: s.roomId,
          leaves: s.leaves,
          awayMs: s.awayMs,
        };
        const next = nextPhase(s);
        const round = advanceRound(s);
        const auto = next === "focus" ? s.autoStartFocus : s.autoStartBreaks;
        const base = { ...fresh(next, s.minutes), round };
        const now = Date.now();
        set(auto ? { ...base, status: "running", endsAt: now + base.remainingMs, startedAt: now, runningSince: now } : base);
        if (s.phase === "focus") record(session);
        for (const l of listeners) l(session, next);
      },
    }),
    {
      name: "nook-timer",
      version: 1,
      // older saves (no version yet) keep what still fits; missing fields come from the defaults
      migrate: (old) => old as never,
      // what is undefined isn't in the saved JSON: without these, taking over another tab's state kept this tab's own
      merge: (saved, now) => ({ ...now, taskId: undefined, subjectId: undefined, ...(saved as object | undefined) }),
      partialize: (s) => {
        // functions are dropped automatically; roomId is never restored
        const { roomId: _r, ...rest } = s;
        return rest;
      },
    },
  ),
);

/** The saved timer (shared by every tab) no longer runs to this end: another tab completed, paused or stopped it. */
function movedOnElsewhere(endsAt: number) {
  try {
    const saved = JSON.parse(localStorage.getItem("nook-timer") ?? "null") as { state?: { endsAt?: number | null } } | null;
    return !!saved?.state && saved.state.endsAt !== endsAt;
  } catch {
    return false;
  }
}

/** Two tabs are one timer: a change made in another tab (start, pause, the end of a phase) is taken over here. */
export const followOtherTabs = (e: Pick<StorageEvent, "key" | "newValue">) => {
  if (e.key === "nook-timer" && e.newValue) void useTimer.persist.rehydrate();
};

function fresh(phase: Phase, minutes: Record<Phase, number>) {
  return {
    phase,
    status: "idle" as const,
    endsAt: null,
    remainingMs: ms(minutes[phase]),
    startedAt: null,
    elapsedBeforePauseMs: 0,
    runningSince: null,
    pausedAt: null,
    carried: false,
    leaves: 0,
    awayMs: 0,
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
/**
 * When a focus left in the background must pause (離開多久就暫停: hidden at + the setting), set by the away guard
 * while the page is hidden. The ticker checks it before completing: a focus that was due to pause before its end
 * pauses there, instead of completing with the time away counted (on waking, the ticker may run first).
 */
let awayDue: number | null = null;
export const setAwayDue = (t: number | null) => void (awayDue = t);

/** One look at the clock: pause a focus due to pause for being away, or complete a phase whose end has passed. */
export function tickTimer() {
  const s = useTimer.getState();
  if (s.status !== "running") return;
  const now = Date.now();
  if (awayDue != null && s.phase === "focus" && now >= awayDue && (!s.endsAt || awayDue < s.endsAt)) {
    s.pause(awayDue);
    return;
  }
  // out of view, a second later: with the room open in two tabs, the one being looked at ends the phase (its chime, its
  // celebration). The end that is recorded is the same.
  const wait = typeof document !== "undefined" && document.visibilityState === "hidden" ? 1000 : 0;
  if (s.endsAt && now >= s.endsAt + wait) s._complete();
}

export function useTimerTicker() {
  useEffect(() => {
    const tick = tickTimer;
    const id = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("storage", followOtherTabs);
    tick();
    return () => {
      window.clearInterval(id);
      window.removeEventListener("storage", followOtherTabs);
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

/** The ms a timer face shows right now (non-hook, for canvases and titles): time left, or for a stopwatch time focused. */
export function readingMs(s: Pick<TimerState, "mode" | "status" | "endsAt" | "remainingMs" | "elapsedBeforePauseMs" | "runningSince">, now = Date.now()) {
  if (s.mode === "stopwatch") return focusedMs(s, now);
  return s.status === "running" && s.endsAt ? Math.max(0, s.endsAt - now) : s.remainingMs;
}

/** What the timer shows, re-rendering ~4×/s while running: `up` for a stopwatch (time focused), else time left. */
export function useTimerReading(): { ms: number; up: boolean } {
  const s = useTimer();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (s.status !== "running") return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [s.status]);
  return { ms: readingMs(s, s.status === "running" ? Math.max(now, s.runningSince ?? now) : now), up: s.mode === "stopwatch" };
}

/** mm:ss, or h:mm:ss from an hour (a stopwatch runs past 60 minutes). */
export const formatTimer = (ms: number, up = false) => {
  const total = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
};

export const formatMs = (msLeft: number) => {
  const total = Math.ceil(msLeft / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};
