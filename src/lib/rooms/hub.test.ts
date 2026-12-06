import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apply, getRoom, subscribe } from "./hub";
import type { RoomEvent } from "./protocol";

const A = "aaaaaaaaaa";
const B = "bbbbbbbbbb";
let n = 0;
const code = () => "cdefghjkmn"[n++].repeat(6); // a fresh room per test

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-03T20:00:00Z") }));
afterEach(() => vi.useRealTimers());

describe("room hub", () => {
  it("first joiner hosts; host passes on when they leave", () => {
    const c = code();
    apply(c, { type: "join", id: A, name: "甲" });
    apply(c, { type: "join", id: B, name: "乙" });
    expect(getRoom(c)?.hostId).toBe(A);
    apply(c, { type: "leave", id: A });
    expect(getRoom(c)?.hostId).toBe(B);
  });

  it("only the host changes the room's scene", () => {
    const c = code();
    apply(c, { type: "join", id: A, name: "甲" });
    apply(c, { type: "join", id: B, name: "乙" });
    expect(apply(c, { type: "scene", id: B, sceneId: "sakura-river" })).toEqual({ ok: false, error: "host-only" });
    expect(apply(c, { type: "scene", id: A, sceneId: "sakura-river" }).ok).toBe(true);
    expect(getRoom(c)?.sceneId).toBe("sakura-river");
  });

  it("rejects actions from non-members", () => {
    const c = code();
    apply(c, { type: "join", id: A, name: "甲" });
    expect(apply(c, { type: "timer", id: B, op: "start" })).toEqual({ ok: false, error: "not-member" });
  });

  it("a finished focus rolls into a running short break; the break end waits for start", () => {
    const c = code();
    apply(c, { type: "join", id: A, name: "甲" });
    apply(c, { type: "timer", id: A, op: "start" });
    vi.advanceTimersByTime(25 * 60_000 + 1);
    apply(c, { type: "heartbeat", id: A, state: "focus", focusedMs: 0 }); // any action settles
    let t = getRoom(c)!.timer;
    expect([t.phase, t.status, t.round]).toEqual(["short", "running", 1]);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    apply(c, { type: "heartbeat", id: A, state: "break", focusedMs: 0 });
    t = getRoom(c)!.timer;
    expect([t.phase, t.status]).toEqual(["focus", "idle"]);
  });

  it("pause keeps the remaining time; subscribers get snapshots", () => {
    const c = code();
    const seen: RoomEvent[] = [];
    const off = subscribe(c, (e) => seen.push(e));
    apply(c, { type: "join", id: A, name: "甲" });
    apply(c, { type: "timer", id: A, op: "start" });
    vi.advanceTimersByTime(60_000);
    apply(c, { type: "timer", id: A, op: "pause" });
    expect(getRoom(c)!.timer.remainingMs).toBe(24 * 60_000);
    expect(seen.filter((e) => e.type === "snapshot").length).toBeGreaterThanOrEqual(4);
    off();
  });
});
