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

  it("in a shared room it stops and waits for the room to push the next phase", () => {
    timer().syncTo({ roomId: "r1", phase: "focus", endsAt: T0 + 25 * MIN, remainingMs: 25 * MIN });
    const seen = vi.fn();
    listen(seen);
    vi.setSystemTime(T0 + 25 * MIN);
    timer()._complete();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0][0].roomId).toBe("r1");
    expect(timer().status).toBe("paused");
    expect(timer().endsAt).toBeNull();
    expect(timer().remainingMs).toBe(0);
    expect(timer().phase).toBe("focus");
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

describe("timer store: room sync", () => {
  it("syncTo with endsAt follows the room as running", () => {
    timer().syncTo({ roomId: "r1", phase: "short", endsAt: T0 + 5 * MIN, remainingMs: 5 * MIN });
    const s = timer();
    expect(s.roomId).toBe("r1");
    expect(s.phase).toBe("short");
    expect(s.status).toBe("running");
    expect(s.endsAt).toBe(T0 + 5 * MIN);
  });

  it("syncTo without endsAt follows the room as paused", () => {
    timer().syncTo({ roomId: "r1", phase: "focus", endsAt: null, remainingMs: 12 * MIN });
    expect(timer().status).toBe("paused");
    expect(timer().remainingMs).toBe(12 * MIN);
  });

  it("local controls are disabled while following a room", () => {
    timer().syncTo({ roomId: "r1", phase: "focus", endsAt: null, remainingMs: 12 * MIN });
    timer().start();
    expect(timer().status).toBe("paused");
    timer().reset();
    expect(timer().remainingMs).toBe(12 * MIN);
    timer().skip();
    expect(timer().phase).toBe("focus");
    timer().setPhase("long");
    expect(timer().phase).toBe("focus");
    timer().syncTo({ roomId: "r1", phase: "focus", endsAt: T0 + MIN, remainingMs: MIN });
    timer().pause();
    expect(timer().status).toBe("running");
  });

  it("syncTo(null) leaves the room and returns to a fresh idle timer", () => {
    timer().syncTo({ roomId: "r1", phase: "long", endsAt: T0 + MIN, remainingMs: MIN });
    timer().syncTo(null);
    const s = timer();
    expect(s.roomId).toBeUndefined();
    expect(s.status).toBe("idle");
    expect(s.remainingMs).toBe(s.minutes[s.phase] * MIN);
    timer().start();
    expect(timer().status).toBe("running");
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
