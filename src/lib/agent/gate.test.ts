import { describe, expect, it } from "vitest";
import { DAILY_CAP, NUDGE_GAP_MS, gate, type GateInput } from "./gate";

const base: GateInput = { level: "sometimes", moment: "session_done", now: 1_000_000_000, hour: 15, typing: false, focusRunning: false, lastAt: null, today: 0 };

describe("nudge gate", () => {
  it("lets a fitting moment through", () => expect(gate(base)).toEqual({ ok: true }));
  it("never speaks when set to quiet", () => expect(gate({ ...base, level: "quiet" })).toEqual({ ok: false, reason: "level" }));
  it("keeps 偶爾 to the moments that matter; 常常 also checks breaks and plan steps", () => {
    expect(gate({ ...base, moment: "break_over" })).toEqual({ ok: false, reason: "moment" });
    expect(gate({ ...base, level: "often", moment: "break_over" })).toEqual({ ok: true });
    expect(gate({ ...base, level: "often", moment: "plan_task_done" })).toEqual({ ok: true });
  });
  it("waits while typing or during a running focus session", () => {
    expect(gate({ ...base, typing: true })).toMatchObject({ reason: "typing" });
    expect(gate({ ...base, focusRunning: true })).toMatchObject({ reason: "focus" });
  });
  it("stays quiet at night unless the student asked for that time", () => {
    expect(gate({ ...base, hour: 23 })).toMatchObject({ reason: "night" });
    expect(gate({ ...base, hour: 3 })).toMatchObject({ reason: "night" });
    expect(gate({ ...base, hour: 23, moment: "followup", asked: true })).toEqual({ ok: true });
  });
  it("speaks at most once per 30 minutes", () => {
    expect(gate({ ...base, lastAt: base.now - NUDGE_GAP_MS + 1 })).toMatchObject({ reason: "gap" });
    expect(gate({ ...base, lastAt: base.now - NUDGE_GAP_MS })).toEqual({ ok: true });
  });
  it("has a daily cap per level", () => {
    expect(gate({ ...base, today: DAILY_CAP.sometimes })).toMatchObject({ reason: "cap" });
    expect(gate({ ...base, level: "often", today: DAILY_CAP.sometimes })).toEqual({ ok: true });
  });
});
