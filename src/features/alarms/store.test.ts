import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// There is no vitest config, so the "@" alias is not resolved here. Mock the
// module by its import specifier; the store only needs a unique id.
let uuidCounter = 0;
vi.mock("@/lib/uuid", () => ({ uuid: () => `uuid-${++uuidCounter}` }));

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
let initial: ReturnType<Mod["useAlarms"]["getState"]>;

beforeAll(async () => {
  mod = await import("./store");
  initial = mod.useAlarms.getState();
});

const MIN = 60_000;
const T0 = new Date(2026, 11, 6, 22, 0, 0).getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  mod.useAlarms.setState(initial, true);
});

afterEach(() => {
  vi.useRealTimers();
});

const st = () => mod.useAlarms.getState();
const addOne = (over: Partial<{ time: string; days: number[]; kind: "alarm" | "reminder"; label: string }> = {}) => {
  st().addAlarm({ time: "07:30", days: [], kind: "alarm", label: "wake", ...over });
  return st().alarms[st().alarms.length - 1];
};

describe("alarms: addAlarm / updateAlarm / removeAlarm", () => {
  it("adds an alarm that is on and armed now, with a fresh id", () => {
    const a = addOne();
    expect(st().alarms).toHaveLength(1);
    expect(a.on).toBe(true);
    expect(a.armedAt).toBe(T0);
    expect(a.id).toMatch(/^uuid-\d+$/);
    expect(a.time).toBe("07:30");
    expect(a.kind).toBe("alarm");
  });

  it("gives every alarm a different id", () => {
    const a = addOne();
    const b = addOne();
    expect(a.id).not.toBe(b.id);
  });

  it("changing the label keeps armedAt", () => {
    const a = addOne();
    vi.setSystemTime(T0 + 10 * MIN);
    st().updateAlarm(a.id, { label: "gym" });
    const u = st().alarms[0];
    expect(u.label).toBe("gym");
    expect(u.armedAt).toBe(T0);
  });

  it("changing time, days or on re-arms the alarm at now", () => {
    const a = addOne();
    vi.setSystemTime(T0 + 10 * MIN);
    st().updateAlarm(a.id, { time: "08:00" });
    expect(st().alarms[0].armedAt).toBe(T0 + 10 * MIN);

    vi.setSystemTime(T0 + 20 * MIN);
    st().updateAlarm(a.id, { days: [1, 2] });
    expect(st().alarms[0].armedAt).toBe(T0 + 20 * MIN);
    expect(st().alarms[0].days).toEqual([1, 2]);

    vi.setSystemTime(T0 + 30 * MIN);
    st().updateAlarm(a.id, { on: false });
    st().updateAlarm(a.id, { on: true });
    expect(st().alarms[0].armedAt).toBe(T0 + 30 * MIN);
    expect(st().alarms[0].on).toBe(true);
  });

  it("switching off keeps the stored armedAt", () => {
    const a = addOne();
    vi.setSystemTime(T0 + 5 * MIN);
    st().updateAlarm(a.id, { on: false });
    expect(st().alarms[0].on).toBe(false);
    expect(st().alarms[0].armedAt).toBe(T0);
  });

  it("updating one alarm leaves the others untouched", () => {
    const a = addOne({ label: "a" });
    const b = addOne({ label: "b" });
    st().updateAlarm(a.id, { label: "changed" });
    expect(st().alarms.find((x) => x.id === b.id)?.label).toBe("b");
  });

  it("updateAlarm on an unknown id changes nothing", () => {
    addOne();
    const before = st().alarms;
    st().updateAlarm("nope", { label: "x" });
    expect(st().alarms.map((x) => x.label)).toEqual(before.map((x) => x.label));
  });

  it("removeAlarm deletes it and any ringing entry for it", () => {
    const a = addOne();
    const b = addOne({ label: "other" });
    st().ring({ id: a.id, label: "wake", kind: "alarm", at: T0, missed: false });
    st().ring({ id: b.id, label: "other", kind: "alarm", at: T0, missed: false });
    st().removeAlarm(a.id);
    expect(st().alarms.map((x) => x.id)).toEqual([b.id]);
    expect(st().ringing.map((r) => r.id)).toEqual([b.id]);
  });
});

describe("alarms: pins", () => {
  it("trims the text", () => {
    st().addPin("  read chapter 3  ");
    expect(st().pins).toHaveLength(1);
    expect(st().pins[0].text).toBe("read chapter 3");
  });

  it("ignores blank text", () => {
    st().addPin("   ");
    st().addPin("");
    expect(st().pins).toEqual([]);
  });

  it("cuts text to 140 characters", () => {
    st().addPin("x".repeat(200));
    expect(st().pins[0].text).toHaveLength(140);
  });

  it("keeps at most 5 pins, dropping the oldest", () => {
    for (let i = 1; i <= 7; i++) st().addPin(`pin ${i}`);
    expect(st().pins.map((p) => p.text)).toEqual(["pin 3", "pin 4", "pin 5", "pin 6", "pin 7"]);
  });

  it("removePin deletes by id", () => {
    st().addPin("a");
    st().addPin("b");
    const [a, b] = st().pins;
    st().removePin(a.id);
    expect(st().pins.map((p) => p.id)).toEqual([b.id]);
  });
});

describe("alarms: countdown", () => {
  it("startCountdown sets endsAt from now and the total", () => {
    st().startCountdown(2);
    expect(st().countdown).toEqual({ endsAt: T0 + 2 * MIN, left: null, total: 2 * MIN });
  });

  it("pauseCountdown stores what is left", () => {
    st().startCountdown(2);
    vi.setSystemTime(T0 + 30_000);
    st().pauseCountdown();
    expect(st().countdown).toEqual({ endsAt: null, left: 90_000, total: 2 * MIN });
  });

  it("pauseCountdown never stores a negative remainder", () => {
    st().startCountdown(1);
    vi.setSystemTime(T0 + 5 * MIN);
    st().pauseCountdown();
    expect(st().countdown?.left).toBe(0);
  });

  it("resumeCountdown continues from the paused remainder, not from the total", () => {
    st().startCountdown(2);
    vi.setSystemTime(T0 + 30_000);
    st().pauseCountdown();
    vi.setSystemTime(T0 + 10 * MIN); // paused for a long while
    st().resumeCountdown();
    expect(st().countdown).toEqual({ endsAt: T0 + 10 * MIN + 90_000, left: null, total: 2 * MIN });
  });

  it("pause and resume are no-ops in the wrong state", () => {
    st().pauseCountdown(); // no countdown at all
    expect(st().countdown).toBeNull();
    st().resumeCountdown();
    expect(st().countdown).toBeNull();

    st().startCountdown(1);
    const running = st().countdown;
    st().resumeCountdown(); // already running
    expect(st().countdown).toEqual(running);
  });

  it("clearCountdown removes the countdown and only its own ringing entries", () => {
    st().startCountdown(1);
    st().ring({ id: "c", label: "timer", kind: "countdown", at: T0, missed: false });
    st().ring({ id: "a", label: "alarm", kind: "alarm", at: T0, missed: false });
    st().clearCountdown();
    expect(st().countdown).toBeNull();
    expect(st().ringing.map((r) => r.id)).toEqual(["a"]);
  });
});

describe("alarms: ring / dismiss", () => {
  const r = (id: string) => ({ id, label: id, kind: "alarm" as const, at: T0, missed: false });

  it("ring adds to what is ringing", () => {
    st().ring(r("a"));
    st().ring(r("b"));
    expect(st().ringing.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("ringing the same id again replaces the entry instead of duplicating it", () => {
    st().ring(r("a"));
    st().ring({ ...r("a"), missed: true });
    expect(st().ringing).toHaveLength(1);
    expect(st().ringing[0].missed).toBe(true);
  });

  it("dismiss(id) removes just that one", () => {
    st().ring(r("a"));
    st().ring(r("b"));
    st().dismiss("a");
    expect(st().ringing.map((x) => x.id)).toEqual(["b"]);
  });

  it("dismiss() with no id clears everything ringing", () => {
    st().ring(r("a"));
    st().ring(r("b"));
    st().dismiss();
    expect(st().ringing).toEqual([]);
  });
});

describe("alarms: snooze", () => {
  const r = (id: string, label = "wake") => ({ id, label, kind: "alarm" as const, at: T0, missed: false });

  it("creates a one-off alarm named snooze-… at now plus the minutes", () => {
    const a = addOne();
    st().ring(r(a.id));
    st().snooze(a.id, 9);
    const snoozed = st().alarms.find((x) => x.id.startsWith("snooze-"));
    expect(snoozed).toBeDefined();
    expect(snoozed!.time).toBe("22:09");
    expect(snoozed!.days).toEqual([]);
    expect(snoozed!.on).toBe(true);
    expect(snoozed!.kind).toBe("alarm");
    expect(snoozed!.label).toBe("wake");
    expect(snoozed!.armedAt).toBe(T0);
  });

  it("removes the ringing entry it snoozed", () => {
    const a = addOne();
    st().ring(r(a.id));
    st().snooze(a.id, 5);
    expect(st().ringing).toEqual([]);
  });

  it("the original alarm stays in place", () => {
    const a = addOne();
    st().ring(r(a.id));
    st().snooze(a.id, 5);
    expect(st().alarms.find((x) => x.id === a.id)).toBeDefined();
  });

  it("wraps past midnight into the next day's clock time", () => {
    vi.setSystemTime(new Date(2026, 11, 6, 23, 55).getTime());
    const a = addOne();
    st().ring(r(a.id));
    st().snooze(a.id, 10);
    const snoozed = st().alarms.find((x) => x.id.startsWith("snooze-"));
    expect(snoozed!.time).toBe("00:05");
  });

  it("does nothing to alarms when the id is not ringing", () => {
    addOne();
    const before = st().alarms.length;
    st().snooze("not-ringing", 5);
    expect(st().alarms).toHaveLength(before);
  });
});
