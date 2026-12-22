import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// node has no localStorage; zustand persist needs one. Stub before the store is imported.
const memory = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: (i: number) => Array.from(memory.keys())[i] ?? null,
  get length() {
    return memory.size;
  },
} as Storage;
// persist looks for it on window
(globalThis as { window?: unknown }).window = { localStorage: globalThis.localStorage };

type Mod = typeof import("./store");
let mod: Mod;
let initial: ReturnType<Mod["useTimer"]["getState"]>;

beforeAll(async () => {
  mod = await import("./store");
  initial = mod.useTimer.getState();
});

const MIN = 60_000;
const T0 = new Date(2026, 11, 6, 10, 0, 0).getTime();
let unsubscribers: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  mod.useTimer.setState(initial, true);
});

afterEach(() => {
  unsubscribers.forEach((u) => u());
  unsubscribers = [];
  vi.useRealTimers();
});

const timer = () => mod.useTimer.getState();
const listen = (fn: Parameters<Mod["timerEvents"]["onComplete"]>[0]) => {
  const off = mod.timerEvents.onComplete(fn);
  unsubscribers.push(off);
  return fn;
};

describe("timer store: initial state", () => {
  it("starts idle on a 25 minute focus with round 0", () => {
    const s = timer();
    expect(s.phase).toBe("focus");
    expect(s.status).toBe("idle");
    expect(s.round).toBe(0);
    expect(s.remainingMs).toBe(25 * MIN);
    expect(s.endsAt).toBeNull();
    expect(s.roundsBeforeLong).toBe(4);
  });
});

describe("timer store: start / pause / resume", () => {
  it("start sets endsAt to now plus the remaining time", () => {
    timer().start();
    const s = timer();
    expect(s.status).toBe("running");
    expect(s.endsAt).toBe(T0 + 25 * MIN);
    expect(s.startedAt).toBe(T0);
    expect(s.runningSince).toBe(T0);
  });

  it("start is a no-op while already running", () => {
    timer().start();
    const before = timer();
    vi.advanceTimersByTime(5_000);
    timer().start();
    expect(timer().endsAt).toBe(before.endsAt);
    expect(timer().runningSince).toBe(T0);
  });

  it("while running, remainingMs stays as the stored value and endsAt is the source of truth", () => {
    timer().start();
    vi.advanceTimersByTime(10 * MIN);
    expect(timer().endsAt! - Date.now()).toBe(15 * MIN);
    expect(timer().remainingMs).toBe(25 * MIN);
  });

  it("pause freezes the remaining time at endsAt minus now", () => {
    timer().start();
    vi.advanceTimersByTime(4 * MIN);
    timer().pause();
    const s = timer();
    expect(s.status).toBe("paused");
    expect(s.remainingMs).toBe(21 * MIN);
    expect(s.endsAt).toBeNull();
    expect(s.runningSince).toBeNull();
    expect(s.elapsedBeforePauseMs).toBe(4 * MIN);
  });

  it("pause does nothing when idle or already paused", () => {
    timer().pause();
    expect(timer().status).toBe("idle");
    timer().start();
    vi.advanceTimersByTime(MIN);
    timer().pause();
    const paused = timer();
    vi.advanceTimersByTime(MIN);
    timer().pause();
    expect(timer().remainingMs).toBe(paused.remainingMs);
    expect(timer().elapsedBeforePauseMs).toBe(paused.elapsedBeforePauseMs);
  });

  it("resume continues from the paused remainder and keeps startedAt", () => {
    timer().start();
    vi.advanceTimersByTime(4 * MIN);
    timer().pause();
    vi.advanceTimersByTime(30 * MIN); // time spent paused must not count
    timer().start();
    const s = timer();
    expect(s.status).toBe("running");
    expect(s.startedAt).toBe(T0);
    expect(s.endsAt).toBe(Date.now() + 21 * MIN);
    expect(s.elapsedBeforePauseMs).toBe(4 * MIN);
  });

  it("accumulates elapsed running time across several pauses", () => {
    timer().start();
    vi.advanceTimersByTime(3 * MIN);
    timer().pause();
    timer().start();
    vi.advanceTimersByTime(2 * MIN);
    timer().pause();
    expect(timer().elapsedBeforePauseMs).toBe(5 * MIN);
    expect(timer().remainingMs).toBe(20 * MIN);
  });
});

describe("timer store: reset / setPhase / configure", () => {
  it("reset returns to idle with the full time of the current phase, keeping the round", () => {
    timer().start();
    vi.advanceTimersByTime(MIN);
    timer().reset();
    const s = timer();
    expect(s.status).toBe("idle");
    expect(s.remainingMs).toBe(25 * MIN);
    expect(s.endsAt).toBeNull();
    expect(s.startedAt).toBeNull();
    expect(s.elapsedBeforePauseMs).toBe(0);
  });

  it("setPhase switches phase and resets to that phase's full time", () => {
    timer().setPhase("long");
    expect(timer().phase).toBe("long");
    expect(timer().remainingMs).toBe(15 * MIN);
    expect(timer().status).toBe("idle");
    timer().setPhase("short");
    expect(timer().remainingMs).toBe(5 * MIN);
  });

  it("configure updates minutes and, when idle, the remaining time of the current phase", () => {
    timer().configure({ minutes: { focus: 50, short: 10, long: 20 } });
    expect(timer().minutes).toEqual({ focus: 50, short: 10, long: 20 });
    expect(timer().remainingMs).toBe(50 * MIN);
  });

  it("configure while running leaves the running countdown alone", () => {
    timer().start();
    const endsAt = timer().endsAt;
    timer().configure({ minutes: { focus: 50, short: 10, long: 20 } });
    expect(timer().endsAt).toBe(endsAt);
    expect(timer().remainingMs).toBe(25 * MIN);
  });

  it("configure can change rounds and auto-start flags", () => {
    timer().configure({ roundsBeforeLong: 2, autoStartFocus: true, autoStartBreaks: false });
    expect(timer().roundsBeforeLong).toBe(2);
    expect(timer().autoStartFocus).toBe(true);
    expect(timer().autoStartBreaks).toBe(false);
  });

  it("linkTask stores task and subject", () => {
    timer().linkTask("t1", "s1");
    expect(timer().taskId).toBe("t1");
    expect(timer().subjectId).toBe("s1");
  });
});

describe("timer store: skip and round counting", () => {
  it("skipping a focus goes to a short break and counts one round", () => {
    timer().skip();
    expect(timer().phase).toBe("short");
    expect(timer().round).toBe(1);
    expect(timer().remainingMs).toBe(5 * MIN);
  });

  it("skipping a break goes back to focus without changing the round", () => {
    timer().skip(); // focus -> short, round 1
    timer().skip(); // short -> focus
    expect(timer().phase).toBe("focus");
    expect(timer().round).toBe(1);
  });

  it("the fourth focus of a cycle leads to a long break and the round wraps to 0", () => {
    for (let i = 0; i < 3; i++) {
      timer().skip(); // focus -> short
      timer().skip(); // short -> focus
    }
    expect(timer().round).toBe(3);
    timer().skip(); // 4th focus
    expect(timer().phase).toBe("long");
    expect(timer().round).toBe(0);
    expect(timer().remainingMs).toBe(15 * MIN);
  });

  it("skip returns to idle even when the timer was running", () => {
    timer().start();
    timer().skip();
    expect(timer().status).toBe("idle");
    expect(timer().endsAt).toBeNull();
  });

  it("roundsBeforeLong controls when the long break comes", () => {
    timer().configure({ roundsBeforeLong: 2 });
    timer().skip(); // focus 1 -> short
    timer().skip(); // short -> focus
    timer().skip(); // focus 2 -> long
    expect(timer().phase).toBe("long");
    expect(timer().round).toBe(0);
  });

  it("with roundsBeforeLong 1 every focus is followed by a long break", () => {
    timer().configure({ roundsBeforeLong: 1 });
    timer().skip();
    expect(timer().phase).toBe("long");
  });
});

describe("timer store: _complete", () => {
  it("does nothing when the timer is not running", () => {
    const seen = vi.fn();
    listen(seen);
    timer()._complete();
    expect(seen).not.toHaveBeenCalled();
    expect(timer().phase).toBe("focus");
  });

  it("trusts the caller: completes a running timer even before endsAt", () => {
    // _complete trusts the caller: it always completes a running timer.
    timer().start();
    const seen = vi.fn();
    listen(seen);
    timer()._complete();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("auto-starts the break by default and notifies listeners with the completed focus session", () => {
    const seen = vi.fn();
    listen(seen);
    timer().start();
    vi.setSystemTime(T0 + 25 * MIN);
    timer()._complete();

    expect(seen).toHaveBeenCalledTimes(1);
    const [session, next] = seen.mock.calls[0];
    expect(next).toBe("short");
    expect(session.phase).toBe("focus");
    expect(session.startedAt).toBe(T0);
    expect(session.endedAt).toBe(T0 + 25 * MIN);
    expect(session.durationMs).toBe(25 * MIN);

    const s = timer();
    expect(s.phase).toBe("short");
    expect(s.status).toBe("running");
    expect(s.round).toBe(1);
    expect(s.endsAt).toBe(T0 + 30 * MIN);
    expect(s.startedAt).toBe(T0 + 25 * MIN);
  });

  it("durationMs excludes paused time", () => {
    const seen = vi.fn();
    listen(seen);
    timer().start();
    vi.advanceTimersByTime(10 * MIN);
    timer().pause();
    vi.advanceTimersByTime(60 * MIN);
    timer().start();
    vi.setSystemTime(Date.now() + 15 * MIN);
    timer()._complete();
    const session = seen.mock.calls[0][0];
    expect(session.durationMs).toBe(25 * MIN);
    expect(session.startedAt).toBe(T0);
  });

  it("does not auto-start the break when autoStartBreaks is off", () => {
    timer().configure({ autoStartBreaks: false });
    timer().start();
    vi.setSystemTime(T0 + 25 * MIN);
    timer()._complete();
    expect(timer().phase).toBe("short");
    expect(timer().status).toBe("idle");
    expect(timer().remainingMs).toBe(5 * MIN);
  });

  it("pausing as of an earlier moment (a phone asleep through it) gives back the time since then", () => {
    timer().start(); // 25-minute focus
    vi.setSystemTime(T0 + 3 * MIN);
    timer().pause(T0 + 1 * MIN); // it should have paused two minutes ago
    expect(timer().status).toBe("paused");
    expect(timer().remainingMs).toBe(24 * MIN);
    expect(timer().elapsedBeforePauseMs).toBe(1 * MIN);
    // never before it started, never in the future
    timer().start();
    vi.setSystemTime(T0 + 5 * MIN);
    timer().pause(T0);
    expect(timer().remainingMs).toBe(24 * MIN);
    timer().start();
    vi.setSystemTime(T0 + 6 * MIN);
    timer().pause(T0 + 60 * MIN);
    expect(timer().remainingMs).toBe(23 * MIN);
  });

  it("paused late one study day and resumed the next: the first part is kept on its own day, the rest is a new focus", () => {
    const got: { startedAt: number; endedAt: number; durationMs: number }[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((x) => void got.push(x)));
    const night = new Date(2026, 11, 6, 22, 0, 0).getTime();
    vi.setSystemTime(night);
    timer().start(); // 25 minutes
    vi.setSystemTime(night + 10 * MIN);
    timer().pause();
    const morning = new Date(2026, 11, 7, 9, 0, 0).getTime();
    vi.setSystemTime(morning);
    timer().start();
    expect(got).toEqual([expect.objectContaining({ startedAt: night, endedAt: night + 10 * MIN, durationMs: 10 * MIN })]);
    expect(timer().startedAt).toBe(morning);
    expect(timer().remainingMs).toBe(15 * MIN); // the countdown carries on
    vi.setSystemTime(morning + 15 * MIN);
    timer()._complete();
    expect(got[1]).toEqual(expect.objectContaining({ startedAt: morning, durationMs: 15 * MIN }));
  });

  it("a focus paused late and given up the next morning ends when it was paused", () => {
    const got: { endedAt: number; durationMs: number }[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((x) => void got.push(x)));
    const night = new Date(2026, 11, 6, 22, 30).getTime();
    vi.setSystemTime(night);
    timer().start();
    vi.setSystemTime(night + 30 * MIN);
    timer().pause();
    vi.setSystemTime(new Date(2026, 11, 7, 9, 0).getTime());
    timer().reset();
    expect(got).toEqual([expect.objectContaining({ startedAt: night, endedAt: night + 30 * MIN, durationMs: 30 * MIN })]);
  });

  it("the rest of a focus split at the day's turn isn't a whole pomodoro when it completes", () => {
    const got: { pomodoro?: boolean; durationMs: number }[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((x) => void got.push(x)));
    const night = new Date(2026, 11, 6, 22, 0).getTime();
    vi.setSystemTime(night);
    timer().start();
    vi.setSystemTime(night + 20 * MIN);
    timer().pause();
    const morning = new Date(2026, 11, 7, 9, 0).getTime();
    vi.setSystemTime(morning);
    timer().start();
    vi.setSystemTime(morning + 5 * MIN);
    timer()._complete();
    expect(got.map((x) => [x.durationMs / MIN, x.pomodoro])).toEqual([
      [20, false],
      [5, false],
    ]);
    // and the next focus is whole again
    timer().setPhase("focus");
    timer().start();
    vi.setSystemTime(Date.now() + 25 * MIN);
    timer()._complete();
    expect(got.at(-1)?.pomodoro).toBe(true);
  });

  it("away past 離開多久就暫停: the clock pauses it as of then, even when the focus would have ended meanwhile", () => {
    timer().start(); // ends at T0 + 25 min
    mod.setAwayDue(T0 + 2 * MIN); // hidden at T0 + 1 min, 60 s setting
    vi.setSystemTime(T0 + 40 * MIN); // back long after the end
    mod.tickTimer();
    expect(timer().status).toBe("paused");
    expect(timer().phase).toBe("focus");
    expect(timer().remainingMs).toBe(23 * MIN);
    mod.setAwayDue(null);
  });

  it("paused and resumed the same study day stays one focus", () => {
    const got: unknown[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((x) => void got.push(x)));
    timer().start();
    vi.setSystemTime(T0 + 5 * MIN);
    timer().pause();
    vi.setSystemTime(T0 + 3 * 60 * MIN);
    timer().start();
    expect(got).toEqual([]);
    expect(timer().startedAt).toBe(T0);
  });

  it("a finished break auto-starts focus only when autoStartFocus is on", () => {
    timer().setPhase("short");
    timer().start();
    vi.setSystemTime(T0 + 5 * MIN);
    timer()._complete();
    expect(timer().phase).toBe("focus");
    expect(timer().status).toBe("idle");

    timer().configure({ autoStartFocus: true });
    timer().setPhase("short");
    timer().start();
    vi.setSystemTime(Date.now() + 5 * MIN);
    timer()._complete();
    expect(timer().phase).toBe("focus");
    expect(timer().status).toBe("running");
  });

  it("a finished break does not advance the round", () => {
    timer().skip(); // focus done -> round 1, short
    timer().start();
    vi.setSystemTime(Date.now() + 5 * MIN);
    timer()._complete();
    expect(timer().phase).toBe("focus");
    expect(timer().round).toBe(1);
  });

  it("the fourth completed focus gives a long break and resets the round", () => {
    timer().configure({ autoStartBreaks: false, roundsBeforeLong: 4, minutes: { focus: 1, short: 1, long: 1 } });
    const nexts: string[] = [];
    listen((_s, next) => nexts.push(next));
    for (let i = 0; i < 4; i++) {
      timer().start();
      vi.advanceTimersByTime(MIN);
      timer()._complete(); // focus done
      if (i < 3) {
        expect(timer().phase).toBe("short");
        timer().setPhase("focus"); // skip the break
      }
    }
    expect(nexts).toEqual(["short", "short", "short", "long"]);
    expect(timer().round).toBe(0);
    expect(timer().phase).toBe("long");
  });

  it("uses the configured break length for the next phase", () => {
    timer().configure({ minutes: { focus: 25, short: 7, long: 20 } });
    timer().start();
    vi.setSystemTime(T0 + 25 * MIN);
    timer()._complete();
    expect(timer().remainingMs).toBe(7 * MIN);
    expect(timer().endsAt).toBe(T0 + 32 * MIN);
  });

  it("carries the task and subject onto the session", () => {
    const seen = vi.fn();
    listen(seen);
    timer().linkTask("task-1", "subj-1");
    timer().start();
    vi.setSystemTime(T0 + 25 * MIN);
    timer()._complete();
    expect(seen.mock.calls[0][0].taskId).toBe("task-1");
    expect(seen.mock.calls[0][0].subjectId).toBe("subj-1");
  });

  it("in a study room everyone's timer is their own: it runs on, and what it records says which room", () => {
    timer().setRoom("r1");
    timer().start();
    const seen = vi.fn();
    listen(seen);
    vi.setSystemTime(T0 + 25 * MIN);
    timer()._complete();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0][0].roomId).toBe("r1");
    // the break starts as it would alone
    expect(timer().phase).toBe("short");
    timer().setRoom(null);
    expect(timer().roomId).toBeUndefined();
  });
});

describe("timer store: event listeners", () => {
  it("calls every listener and stops calling one after it unsubscribes", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = mod.timerEvents.onComplete(a);
    listen(b);
    timer().start();
    vi.setSystemTime(T0 + 25 * MIN);
    timer()._complete();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    offA();
    timer().start();
    vi.setSystemTime(Date.now() + 5 * MIN);
    timer()._complete();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });
});

describe("timer store: in a study room", () => {
  it("every control stays the person's own", () => {
    timer().setRoom("r1");
    timer().start();
    expect(timer().status).toBe("running");
    timer().pause();
    expect(timer().status).toBe("paused");
    timer().skip();
    expect(timer().phase).toBe("short");
    timer().setPhase("long");
    expect(timer().phase).toBe("long");
    timer().reset();
    expect(timer().status).toBe("idle");
    expect(timer().roomId).toBe("r1");
  });
});

describe("formatMs", () => {
  it("formats minutes and seconds as MM:SS", () => {
    expect(mod.formatMs(25 * MIN)).toBe("25:00");
    expect(mod.formatMs(65_000)).toBe("01:05");
    expect(mod.formatMs(0)).toBe("00:00");
  });

  it("rounds partial seconds up so the display never shows 00:00 early", () => {
    expect(mod.formatMs(1)).toBe("00:01");
    expect(mod.formatMs(1_500)).toBe("00:02");
    expect(mod.formatMs(59_001)).toBe("01:00");
  });
});

describe("focus stopped midway still counts (YPT)", () => {
  const recorded = () => {
    const got: { durationMs: number; pomodoro: boolean; phase: string }[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((s) => got.push({ durationMs: s.durationMs, pomodoro: s.pomodoro, phase: s.phase })));
    return got;
  };

  it("reset after 10 focused minutes keeps them, as no pomodoro; under a minute keeps nothing", () => {
    const got = recorded();
    const t = mod.useTimer.getState();
    t.start();
    vi.advanceTimersByTime(4 * MIN);
    mod.useTimer.getState().pause();
    vi.advanceTimersByTime(30 * MIN); // a pause is not focus
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(6 * MIN);
    mod.useTimer.getState().reset();
    expect(got).toEqual([{ durationMs: 10 * MIN, pomodoro: false, phase: "focus" }]);
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(30_000);
    mod.useTimer.getState().reset();
    expect(got).toHaveLength(1);
  });

  it("skipping or switching away from a focus keeps it; a break skipped is not focus", () => {
    const got = recorded();
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(7 * MIN);
    mod.useTimer.getState().skip(); // → a break
    expect(got.at(-1)).toEqual({ durationMs: 7 * MIN, pomodoro: false, phase: "focus" });
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(3 * MIN);
    mod.useTimer.getState().skip();
    expect(got).toHaveLength(1);
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(2 * MIN);
    mod.useTimer.getState().setPhase("long");
    expect(got.at(-1)?.durationMs).toBe(2 * MIN);
  });

  it("a focus that runs to its end is recorded once, as a pomodoro", () => {
    const got = recorded();
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(25 * MIN);
    mod.useTimer.getState()._complete();
    expect(got).toEqual([{ durationMs: 25 * MIN, pomodoro: true, phase: "focus" }]);
  });

  it("stopwatch: counts up with no end; stopping keeps the time, as no pomodoro", () => {
    const got = recorded();
    mod.useTimer.getState().configure({ mode: "stopwatch" });
    const t = mod.useTimer.getState();
    expect(t.phase).toBe("focus");
    t.start();
    expect(mod.useTimer.getState().endsAt).toBeNull();
    vi.advanceTimersByTime(90 * MIN);
    mod.useTimer.getState()._complete(); // the ticker never ends a stopwatch
    expect(mod.useTimer.getState().status).toBe("running");
    expect(mod.focusedMs(mod.useTimer.getState())).toBe(90 * MIN);
    mod.useTimer.getState().pause();
    vi.advanceTimersByTime(10 * MIN);
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(15 * MIN);
    mod.useTimer.getState().reset();
    expect(got).toEqual([{ durationMs: 105 * MIN, pomodoro: false, phase: "focus" }]);
    mod.useTimer.getState().skip(); // no phases in a stopwatch
    expect(mod.useTimer.getState().phase).toBe("focus");
  });

  it("stopAt: a forgotten stopwatch keeps only the time up to the last sign of someone there", () => {
    const got: { durationMs: number; endedAt: number }[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((s) => got.push({ durationMs: s.durationMs, endedAt: s.endedAt })));
    mod.useTimer.getState().configure({ mode: "stopwatch" });
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(30 * MIN);
    mod.useTimer.getState().pause(); // a 10-minute break mid-way counts as nothing
    vi.advanceTimersByTime(10 * MIN);
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(20 * MIN);
    const last = Date.now(); // the last key pressed
    vi.advanceTimersByTime(3 * 60 * MIN); // left running for three hours
    mod.useTimer.getState().stopAt(last);
    expect(got).toEqual([{ durationMs: 50 * MIN, endedAt: last }]);
    expect(mod.useTimer.getState().status).toBe("idle");
  });

  it("stopAt never counts past now, nor before the start, and leaves a countdown alone", () => {
    const got = recorded();
    mod.useTimer.getState().configure({ mode: "stopwatch" });
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(30 * MIN);
    mod.useTimer.getState().stopAt(Date.now() + 60 * MIN);
    expect(got.at(-1)?.durationMs).toBe(30 * MIN);
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(30 * MIN);
    mod.useTimer.getState().stopAt(0); // before it started: nothing worth keeping
    expect(got).toHaveLength(1);
    mod.useTimer.getState().configure({ mode: "pomodoro" });
    mod.useTimer.getState().start();
    mod.useTimer.getState().stopAt(Date.now());
    expect(mod.useTimer.getState().status).toBe("running");
  });

  it("leaving the page during a focus is counted on it and recorded with it; not during a break or when idle", () => {
    const got: { leaves?: number; awayMs?: number }[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((s) => got.push({ leaves: s.leaves, awayMs: s.awayMs })));
    mod.useTimer.getState().noteAway(5_000); // idle: nothing to count
    mod.useTimer.getState().start();
    mod.useTimer.getState().noteAway(40_000);
    mod.useTimer.getState().noteAway(20_000);
    vi.advanceTimersByTime(10 * MIN);
    mod.useTimer.getState().reset();
    expect(got).toEqual([{ leaves: 2, awayMs: 60_000 }]);
    // a fresh focus starts at none
    expect(mod.useTimer.getState().leaves).toBe(0);
  });

  it("switching modes mid-focus keeps what was focused and starts afresh", () => {
    const got = recorded();
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(12 * MIN);
    mod.useTimer.getState().configure({ mode: "stopwatch" });
    expect(got.at(-1)?.durationMs).toBe(12 * MIN);
    expect(mod.useTimer.getState().status).toBe("idle");
  });
});

describe("switching subject midway", () => {
  it("keeps the stretch so far for the old subject and goes on for the new one", () => {
    const got: { durationMs: number; subjectId?: string; pomodoro: boolean }[] = [];
    unsubscribers.push(mod.timerEvents.onRecord((s) => got.push({ durationMs: s.durationMs, subjectId: s.subjectId, pomodoro: s.pomodoro })));
    mod.useTimer.getState().linkTask(undefined, "math");
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(10 * MIN);
    mod.useTimer.getState().linkTask(undefined, "english");
    expect(got).toEqual([{ durationMs: 10 * MIN, subjectId: "math", pomodoro: false }]);
    expect(mod.useTimer.getState().status).toBe("running");
    vi.advanceTimersByTime(15 * MIN);
    mod.useTimer.getState()._complete();
    expect(got.at(-1)).toEqual({ durationMs: 15 * MIN, subjectId: "english", pomodoro: true });
  });
});

describe("joining a group focus (一起開始)", () => {
  const got: { durationMs: number; pomodoro: boolean }[] = [];
  beforeEach(() => {
    got.length = 0;
    unsubscribers.push(mod.timerEvents.onRecord((s) => void got.push({ durationMs: s.durationMs, pomodoro: s.pomodoro })));
  });

  it("keeps what was running, then counts down to the group's end", () => {
    mod.useTimer.getState().configure({ mode: "stopwatch" });
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(7 * MIN);
    mod.useTimer.getState().startUntil(Date.now() + 25 * MIN, 25);
    expect(got).toEqual([{ durationMs: 7 * MIN, pomodoro: false }]);
    const s = mod.useTimer.getState();
    expect(s).toMatchObject({ phase: "focus", mode: "pomodoro", status: "running", endsAt: Date.now() + 25 * MIN });
    vi.advanceTimersByTime(25 * MIN);
    mod.useTimer.getState()._complete();
    // joined on time: a whole pomodoro
    expect(got.at(-1)).toEqual({ durationMs: 25 * MIN, pomodoro: true });
  });

  it("joined late, what is left is time studied but not a whole pomodoro", () => {
    mod.useTimer.getState().startUntil(Date.now() + 15 * MIN, 25);
    vi.advanceTimersByTime(15 * MIN);
    mod.useTimer.getState()._complete();
    expect(got.at(-1)).toEqual({ durationMs: 15 * MIN, pomodoro: false });
  });

  it("does nothing when the group is about to end", () => {
    mod.useTimer.getState().startUntil(Date.now() + 10_000, 25);
    expect(mod.useTimer.getState().status).toBe("idle");
  });
});

describe("two tabs", () => {
  const got: number[] = [];
  beforeEach(() => {
    got.length = 0;
    unsubscribers.push(mod.timerEvents.onRecord((s) => void got.push(s.durationMs)));
  });
  /** what the other tab leaves in the storage both share */
  const elsewhere = (change: object) => {
    const saved = JSON.parse(memory.get("nook-timer")!) as { state: object; version: number };
    memory.set("nook-timer", JSON.stringify({ ...saved, state: { ...saved.state, ...change } }));
  };

  it("a focus the other tab has already completed is not recorded again", async () => {
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(25 * MIN);
    elsewhere({ phase: "short", status: "running", endsAt: Date.now() + 5 * MIN, startedAt: Date.now(), runningSince: Date.now(), round: 1 });
    mod.tickTimer();
    await vi.advanceTimersByTimeAsync(0);
    expect(got).toEqual([]);
    expect(mod.useTimer.getState()).toMatchObject({ phase: "short", status: "running", round: 1, endsAt: Date.now() + 5 * MIN });
  });

  it("takes over what the other tab did, a task let go there included", async () => {
    mod.useTimer.getState().linkTask("t1", "math");
    mod.useTimer.getState().start();
    elsewhere({ status: "paused", endsAt: null, remainingMs: 9 * MIN, taskId: undefined, subjectId: undefined });
    mod.followOtherTabs({ key: "nook-timer", newValue: memory.get("nook-timer")! });
    await vi.advanceTimersByTimeAsync(0);
    expect(mod.useTimer.getState()).toMatchObject({ status: "paused", remainingMs: 9 * MIN });
    expect(mod.useTimer.getState().taskId).toBeUndefined();
  });

  it("alone, a focus completes and is recorded once", () => {
    mod.useTimer.getState().start();
    vi.advanceTimersByTime(25 * MIN);
    mod.tickTimer();
    mod.tickTimer();
    expect(got).toEqual([25 * MIN]);
  });
});
