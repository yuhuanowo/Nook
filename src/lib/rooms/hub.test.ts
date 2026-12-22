import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apply, getRoom, subscribe, sweep } from "./hub";
import type { FeedItem, RoomEvent } from "./protocol";

const A = "aaaaaaaaaa";
const B = "bbbbbbbbbb";
let n = 0;
const code = () => `room${String(n++).padStart(2, "0")}`; // a fresh room per test

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-03T20:00:00Z") }));
afterEach(() => vi.useRealTimers());

describe("room hub", () => {
  it("first joiner hosts; a reload keeps it, leaving for good passes it on", () => {
    const c = code();
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
    expect(getRoom(c)?.hostId).toBe(A);
    // a reload: leave, then back a moment later, with someone else in the room
    apply(c, { type: "leave", id: A, session: "s-a-000001" });
    vi.advanceTimersByTime(2_000);
    apply(c, { type: "join", id: A, session: "s-a-000002", name: "甲" });
    expect(getRoom(c)?.hostId).toBe(A);
    expect(apply(c, { type: "scene", id: A, sceneId: "sakura-river" }).ok).toBe(true);
    // gone for good: once the grace is over, the host's place goes on
    apply(c, { type: "leave", id: A, session: "s-a-000002" });
    vi.advanceTimersByTime(16_000);
    sweep();
    expect(getRoom(c)?.hostId).toBe(B);
  });

  it("only the host changes the room's scene", () => {
    const c = code();
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
    expect(apply(c, { type: "scene", id: B, sceneId: "sakura-river" })).toEqual({ ok: false, error: "host-only" });
    expect(apply(c, { type: "scene", id: A, sceneId: "sakura-river" }).ok).toBe(true);
    expect(getRoom(c)?.sceneId).toBe("sakura-river");
  });

  it("rejects actions from non-members", () => {
    const c = code();
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    expect(apply(c, { type: "cheer", id: B })).toEqual({ ok: false, error: "not-member" });
  });

  it("everyone's own timer: a heartbeat says the state, since when (on the server's clock), the subject and today", () => {
    const c = code();
    const seen: RoomEvent[] = [];
    const off = subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    const now = Date.now();
    // their phone runs 60 s fast: a stopwatch started 10 minutes ago by it is 10 minutes ago on the server too
    apply(c, {
      type: "heartbeat",
      id: A,
      state: "focus",
      mode: "stopwatch",
      at: now + 60_000,
      since: now + 60_000 - 10 * 60_000,
      endsAt: null,
      subject: { name: "微積分", color: "#4c7ef3" },
      todayMs: 95 * 60_000,
    });
    vi.advanceTimersByTime(1_000); // the room heard of the join a moment ago: this change follows within a second
    const m = (seen.filter((e) => e.type === "snapshot").at(-1) as Extract<RoomEvent, { type: "snapshot" }>).room.members[0];
    expect(m).toMatchObject({ state: "focus", mode: "stopwatch", since: now - 10 * 60_000, endsAt: null, subject: { name: "微積分" }, todayMs: 95 * 60_000 });
    // a start in the future is clamped to now
    const later = Date.now();
    apply(c, { type: "heartbeat", id: A, state: "focus", mode: "pomodoro", at: later, since: later + 3_600_000, endsAt: later + 25 * 60_000, subject: null, todayMs: 0 });
    expect(getRoom(c)!.members.get(A)!.since).toBe(later);
    off();
  });

  it("a heartbeat that changes nothing worth seeing isn't broadcast", () => {
    const c = code();
    const seen: RoomEvent[] = [];
    const off = subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    const started = Date.now() - 60_000;
    const beat = (todayMs: number) => apply(c, { type: "heartbeat", id: A, state: "focus", mode: "pomodoro", at: Date.now(), since: started, endsAt: null, subject: null, todayMs });
    beat(10 * 60_000);
    vi.advanceTimersByTime(1_000);
    const before = seen.length;
    vi.advanceTimersByTime(15_000);
    beat(10 * 60_000 + 15_000); // 15 s more today: not news
    expect(seen.length).toBe(before);
    beat(12 * 60_000); // a minute or more: news
    expect(seen.length).toBe(before + 1);
    off();
  });

  it("someone whose page went quiet leaves the room after a while", () => {
    const c = code();
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
    vi.advanceTimersByTime(30_000);
    apply(c, { type: "heartbeat", id: B, state: "idle", mode: "pomodoro", at: Date.now(), since: null, endsAt: null, subject: null, todayMs: 0 });
    vi.advanceTimersByTime(25_000);
    sweep();
    expect([...getRoom(c)!.members.keys()]).toEqual([B]);
  });
});

describe("what other members can see", () => {
  it("shows handles, never the client ids that act for a member", () => {
    const c = code();
    const seen: RoomEvent[] = [];
    subscribe(c, (e) => seen.push(e));
    const joined = apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
    const last = seen.filter((e) => e.type === "snapshot").at(-1) as Extract<RoomEvent, { type: "snapshot" }>;
    const text = JSON.stringify(seen);
    expect(text).not.toContain(A);
    expect(text).not.toContain(B);
    expect(joined).toMatchObject({ ok: true, handle: expect.any(String) });
    // the handle the join returned is how the member finds themselves, and the host
    expect(last.room.members.map((m) => m.id)).toContain((joined as { handle: string }).handle);
    expect(last.room.hostId).toBe((joined as { handle: string }).handle);
  });

  it("can't be acted on with a handle", () => {
    const c = code();
    const joined = apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" }) as { handle: string };
    apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
    expect(joined.handle).not.toBe(A);
    expect(apply(c, { type: "scene", id: joined.handle, sceneId: "sakura-river" })).toEqual({ ok: false, error: "not-member" });
  });

  it("caps the streams on a room", () => {
    const c = code();
    const offs: (() => void)[] = [];
    for (let i = 0; i < 120; i++) offs.push(subscribe(c, () => {}));
    expect(() => subscribe(c, () => {})).toThrow("rooms-full");
    offs.forEach((o) => o());
    expect(() => subscribe(c, () => {})()).not.toThrow();
  });
  it("a leave from an older connection doesn't remove the newer one (a remount's beacon can land after its re-join)", () => {
    const c = "rmount";
    apply(c, { type: "join", id: A, session: "old-session-1", name: "甲" });
    apply(c, { type: "join", id: A, session: "new-session-2", name: "甲" });
    apply(c, { type: "leave", id: A, session: "old-session-1" });
    expect(getRoom(c)?.members.has(A)).toBe(true);
    apply(c, { type: "leave", id: A, session: "new-session-2" });
    expect(getRoom(c)?.members.has(A)).toBe(false);
  });
});

const C = "cccccccccc";
type Snap = Extract<RoomEvent, { type: "snapshot" }>["room"];
const lastSnap = (seen: RoomEvent[]) => (seen.filter((e) => e.type === "snapshot").at(-1) as Extract<RoomEvent, { type: "snapshot" }>).room as Snap;
const beat = (c: string, id: string, state: "focus" | "break" | "paused" | "idle", endsAt: number | null, since: number | null = Date.now(), subject: { name: string } | null = null) =>
  apply(c, { type: "heartbeat", id, state, mode: "pomodoro", at: Date.now(), since, endsAt, subject, todayMs: 0 });

describe("一起開始: a group focus", () => {
  it("one member starts it, others join; at the end the room is told who saw it through", () => {
    const c = "group1";
    const seen: RoomEvent[] = [];
    subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
    apply(c, { type: "join", id: C, session: "s-c-000001", name: "丙" });
    expect(apply(c, { type: "group-start", id: A, minutes: 25 }).ok).toBe(true);
    const g = lastSnap(seen).group!;
    expect(g).toMatchObject({ minutes: 25, byName: "甲", endsAt: Date.now() + 25 * 60_000 });
    expect(g.joined).toHaveLength(1);
    // one at a time
    expect(apply(c, { type: "group-start", id: B, minutes: 50 })).toEqual({ ok: false, error: "group-running" });
    // a stale or made-up group id doesn't join anything
    expect(apply(c, { type: "group-join", id: B, group: "nope-nope" })).toEqual({ ok: false, error: "no-group" });
    apply(c, { type: "group-join", id: B, group: g.id });
    apply(c, { type: "group-join", id: C, group: g.id });
    expect(lastSnap(seen).group!.joined).toHaveLength(3);
    // their own countdowns end with it (a second of network delay is fine); 丙 pauses halfway and drops out
    // everyone's page beats every 15 s, as real ones do
    const run = (ms: number, cState: "focus" | "paused") => {
      for (let t = 0; t < ms; t += 15_000) {
        vi.advanceTimersByTime(15_000);
        if (Date.now() >= g.endsAt) break;
        beat(c, A, "focus", g.endsAt);
        beat(c, B, "focus", g.endsAt + 1_000);
        beat(c, C, cState, cState === "focus" ? g.endsAt : null);
        sweep();
      }
    };
    run(10 * 60_000, "focus");
    run(15 * 60_000 + 15_000, "paused");
    sweep();
    const done = seen.find((e) => e.type === "group-done") as Extract<RoomEvent, { type: "group-done" }>;
    expect(done).toMatchObject({ minutes: 25, names: ["甲", "乙"] });
    expect(lastSnap(seen).group).toBeNull();
    expect(lastSnap(seen).feed.at(-1)).toMatchObject({ kind: "group-done", n: 2, minutes: 25 });
    // and a new one can start
    expect(apply(c, { type: "group-start", id: B, minutes: 50 }).ok).toBe(true);
  });
});

describe("reactions, one member to another", () => {
  it("reach the room addressed to the receiver's handle, not to yourself, and not in a flood", () => {
    const c = "react1";
    const seen: RoomEvent[] = [];
    subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    const b = (apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" }) as { handle: string }).handle;
    const a = lastSnap(seen).members.find((m) => m.name === "甲")!.id;
    expect(apply(c, { type: "react", id: A, to: a, kind: "cheer" })).toEqual({ ok: false, error: "no-member" });
    expect(apply(c, { type: "react", id: A, to: b, kind: "pat" }).ok).toBe(true);
    expect(seen.at(-1)).toEqual({ type: "react", from: a, name: "甲", to: b, kind: "pat" });
    expect(apply(c, { type: "react", id: A, to: b, kind: "pat" })).toEqual({ ok: false, error: "too-fast" });
    vi.advanceTimersByTime(2_000);
    expect(apply(c, { type: "react", id: A, to: b, kind: "fire" }).ok).toBe(true);
    // the event carries handles only
    expect(JSON.stringify(seen)).not.toContain(A);
  });
});

describe("房間動態", () => {
  it("lists who came, who started what, who saw a focus through, who left", () => {
    const c = "feed01";
    const seen: RoomEvent[] = [];
    subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    const start = Date.now();
    beat(c, A, "focus", start + 25 * 60_000, start, { name: "微積分" });
    vi.advanceTimersByTime(25 * 60_000);
    // the countdown reached its end and the break began
    beat(c, A, "break", Date.now() + 5 * 60_000, Date.now());
    // stopping a countdown early is not "done"
    beat(c, A, "focus", Date.now() + 25 * 60_000, Date.now());
    vi.advanceTimersByTime(3 * 60_000);
    beat(c, A, "idle", null, null);
    apply(c, { type: "leave", id: A, session: "s-a-000001" });
    // a leave is noted once it's clear they aren't just reloading
    vi.advanceTimersByTime(15_000);
    sweep();
    expect(lastSnap(seen).feed.map((f) => [f.kind, f.name, f.subject ?? null, f.minutes ?? null])).toEqual([
      ["join", "甲", null, null],
      ["focus", "甲", "微積分", null],
      ["done", "甲", "微積分", 25],
      ["focus", "甲", null, null],
      ["leave", "甲", null, null],
    ]);
  });
});

describe("房間動態 isn't fooled", () => {
  it("a pause is not a focus done, and resuming isn't a new one", () => {
    const c = "feed02";
    const seen: RoomEvent[] = [];
    subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    const t0 = Date.now();
    apply(c, { type: "heartbeat", id: A, state: "focus", mode: "stopwatch", at: t0, since: t0, endsAt: null, subject: null, todayMs: 0 });
    vi.advanceTimersByTime(10 * 60_000);
    apply(c, { type: "heartbeat", id: A, state: "paused", mode: "stopwatch", at: Date.now(), since: t0, endsAt: null, subject: null, todayMs: 0 });
    apply(c, { type: "heartbeat", id: A, state: "focus", mode: "stopwatch", at: Date.now(), since: t0, endsAt: null, subject: null, todayMs: 0 });
    // a countdown paused just before its end isn't done either
    const end = Date.now() + 25 * 60_000;
    apply(c, { type: "heartbeat", id: A, state: "idle", mode: "stopwatch", at: Date.now(), since: null, endsAt: null, subject: null, todayMs: 0 });
    apply(c, { type: "heartbeat", id: A, state: "focus", mode: "pomodoro", at: Date.now(), since: Date.now(), endsAt: end, subject: null, todayMs: 0 });
    vi.advanceTimersByTime(25 * 60_000 - 5_000);
    apply(c, { type: "heartbeat", id: A, state: "paused", mode: "pomodoro", at: Date.now(), since: Date.now() - 20 * 60_000, endsAt: null, subject: null, todayMs: 0 });
    expect(lastSnap(seen).feed.map((f) => [f.kind, f.minutes ?? null])).toEqual([
      ["join", null],
      ["focus", null],
      ["done", 10], // the stopwatch, stopped
      ["focus", null],
    ]);
  });

  it("a reload (leave, then join a moment later) is the same visit: nothing in the feed, the timer as it was", () => {
    const c = "feed03";
    const seen: RoomEvent[] = [];
    subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    const end = Date.now() + 25 * 60_000;
    beat(c, A, "focus", end);
    const before = lastSnap(seen).feed.length;
    apply(c, { type: "leave", id: A, session: "s-a-000001" });
    vi.advanceTimersByTime(3_000);
    apply(c, { type: "join", id: A, session: "s-a-000002", name: "甲" });
    beat(c, A, "focus", end);
    vi.advanceTimersByTime(20_000);
    sweep();
    expect(lastSnap(seen).feed).toHaveLength(before);
    expect(getRoom(c)!.members.get(A)).toMatchObject({ state: "focus", endsAt: end });
  });
});

describe("一起開始, at the edges", () => {
  it("can't be joined in its last half minute", () => {
    const c = "group2";
    const seen: RoomEvent[] = [];
    subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
    apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
    apply(c, { type: "group-start", id: A, minutes: 5 });
    const g = lastSnap(seen).group!;
    for (let t = 0; t < 4 * 60_000 + 45_000; t += 15_000) {
      vi.advanceTimersByTime(15_000);
      beat(c, A, "focus", g.endsAt);
      beat(c, B, "idle", null, null);
    }
    expect(apply(c, { type: "group-join", id: B, group: g.id })).toEqual({ ok: false, error: "too-late" });
  });

  describe("one person can't flood the room", () => {
    const snaps = (seen: RoomEvent[]) => seen.filter((e) => e.type === "snapshot") as Extract<RoomEvent, { type: "snapshot" }>[];

    it("cheers and renames: one each per two seconds", () => {
      const c = code();
      apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
      expect(apply(c, { type: "cheer", id: A }).ok).toBe(true);
      expect(apply(c, { type: "cheer", id: A })).toEqual({ ok: false, error: "too-fast" });
      expect(apply(c, { type: "rename", id: A, name: "甲甲" }).ok).toBe(true);
      expect(apply(c, { type: "rename", id: A, name: "甲甲甲" })).toEqual({ ok: false, error: "too-fast" });
      vi.advanceTimersByTime(2_000);
      expect(apply(c, { type: "cheer", id: A }).ok).toBe(true);
    });

    it("heartbeats flipping focus and idle: everyone hears at most once a second, the last state included", () => {
      const c = code();
      const seen: RoomEvent[] = [];
      const off = subscribe(c, (e) => seen.push(e));
      apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
      apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" });
      const before = snaps(seen).length;
      for (let i = 0; i < 20; i++) {
        apply(c, { type: "heartbeat", id: B, state: i % 2 ? "idle" : "focus", mode: "stopwatch", at: Date.now(), since: Date.now(), endsAt: null, subject: null, todayMs: 0 });
        vi.advanceTimersByTime(40);
      }
      vi.advanceTimersByTime(1_000);
      const sent = snaps(seen).slice(before);
      expect(sent.length).toBeLessThanOrEqual(2);
      expect(sent.at(-1)!.room.members.find((m) => m.name === "乙")!.state).toBe("idle");
      // and the feed got one "started", not ten
      expect(getRoom(c)!.feed.filter((f: FeedItem) => f.kind === "focus")).toHaveLength(1);
      off();
    });

    it("a reload doesn't reset the reaction limit", () => {
      const c = code();
      apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
      const { handle } = apply(c, { type: "join", id: B, session: "s-b-000001", name: "乙" }) as { handle: string };
      expect(apply(c, { type: "react", id: A, to: handle, kind: "cheer" }).ok).toBe(true);
      apply(c, { type: "leave", id: A, session: "s-a-000001" });
      apply(c, { type: "join", id: A, session: "s-a-000002", name: "甲" });
      expect(apply(c, { type: "react", id: A, to: handle, kind: "cheer" })).toEqual({ ok: false, error: "too-fast" });
    });

    it("a stopwatch said to have started decades ago is held to a day", () => {
      const c = code();
      apply(c, { type: "join", id: A, session: "s-a-000001", name: "甲" });
      apply(c, { type: "heartbeat", id: A, state: "focus", mode: "stopwatch", at: Date.now(), since: 1, endsAt: null, subject: null, todayMs: 0 });
      apply(c, { type: "heartbeat", id: A, state: "idle", mode: "stopwatch", at: Date.now(), since: null, endsAt: null, subject: null, todayMs: 0 });
      const done = getRoom(c)!.feed.find((f: FeedItem) => f.kind === "done");
      expect(done?.minutes).toBeLessThanOrEqual(24 * 60);
    });
  });
});
