import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/mixer/actions", () => ({ applyMix: vi.fn(), setSound: vi.fn() }));
vi.mock("@/features/music/nowPlaying", () => ({ playback: { next: vi.fn(), prev: vi.fn() } }));
vi.mock("@/features/room/store", () => ({ useRoomPrefs: { getState: () => ({ set: vi.fn() }) }, useRoomUi: { getState: () => ({}) } }));
vi.mock("@/features/rooms/timer", () => ({ timer: { start: vi.fn(), pause: vi.fn() } }));
const status = { now: "idle" };
vi.mock("@/features/timer/store", () => ({ useTimer: { getState: () => ({ status: status.now }) } }));
vi.mock("@/i18n/translator", () => ({ tr: () => (k: string) => k }));

const { routeLocal } = await import("./local-router");

describe("what runs here instead of going to the companion", () => {
  beforeEach(() => void (status.now = "idle"));

  it("an answer to the companion's question is not a timer command", () => {
    for (const text of ["繼續", "continue", "Resume"]) expect(routeLocal(text), text).toBeNull();
    status.now = "running";
    expect(routeLocal("繼續")).toBeNull();
  });

  it("with the timer paused, 繼續 resumes it", () => {
    status.now = "paused";
    for (const text of ["繼續", "繼續。", "continue"]) expect(routeLocal(text), text).not.toBeNull();
  });

  it("the plain commands still run here", () => {
    for (const text of ["開始專注", "專注 25 分", "暫停", "繼續計時", "雨聲", "下一首"]) expect(routeLocal(text), text).not.toBeNull();
  });
});
