import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { awaitDecision, callPage, closeRun, decide, deliver, openRun, openRuns } from "./bridge";
import type { AgentEvent } from "./protocol";

describe("tool bridge", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends the call to the page and resumes with the page's real result", async () => {
    const events: AgentEvent[] = [];
    const { runId, token } = openRun((e) => events.push(e));
    const p = callPage(runId, "tu_1", "add_tasks", { tasks: [{ title: "x" }] });
    expect(events).toEqual([{ type: "tool_call", id: "tu_1", name: "add_tasks", input: { tasks: [{ title: "x" }] } }]);
    expect(deliver(runId, token, "tu_1", { ok: true, result: { added: ["a"] }, summary: "加了 1 項" })).toBe(true);
    await expect(p).resolves.toEqual({ ok: true, result: { added: ["a"] }, summary: "加了 1 項" });
    closeRun(runId);
  });

  it("refuses a result with the wrong token, an unknown call, or after the run closed", async () => {
    const { runId, token } = openRun(() => {});
    const p = callPage(runId, "tu_1", "get_today", {});
    expect(deliver(runId, "nope", "tu_1", { ok: true })).toBe(false);
    expect(deliver(runId, token, "tu_2", { ok: true })).toBe(false);
    closeRun(runId);
    await expect(p).resolves.toMatchObject({ ok: false });
    expect(deliver(runId, token, "tu_1", { ok: true })).toBe(false);
    expect(openRuns()).toBe(0);
  });

  it("times out a call the page never answers, as a failure the model can read", async () => {
    const { runId } = openRun(() => {});
    const p = callPage(runId, "tu_1", "get_today", {}, 15_000);
    vi.advanceTimersByTime(15_001);
    await expect(p).resolves.toEqual({ ok: false, error: "頁面 15 秒內沒有回應，可能沒有執行。" });
    closeRun(runId);
  });

  it("fails at once when the run is gone", async () => {
    await expect(callPage("missing", "x", "get_today", {})).resolves.toMatchObject({ ok: false });
  });

  it("waits for the student's answer or approval, and denies when they never answer or leave", async () => {
    const { runId, token } = openRun(() => {});
    const a = awaitDecision(runId, "q1");
    expect(decide(runId, token, "q1", { kind: "answer", answers: { 先讀哪科: "英文" } })).toBe(true);
    await expect(a).resolves.toEqual({ kind: "answer", answers: { 先讀哪科: "英文" } });
    const b = awaitDecision(runId, "ap1", 1000);
    vi.advanceTimersByTime(1001);
    await expect(b).resolves.toMatchObject({ kind: "deny" });
    const c = awaitDecision(runId, "ap2");
    closeRun(runId);
    await expect(c).resolves.toMatchObject({ kind: "deny" });
  });
});
