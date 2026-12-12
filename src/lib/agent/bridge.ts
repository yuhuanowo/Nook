import type { AgentEvent } from "./protocol";
import type { PageResult } from "./tool-specs";

/*
 * The tool bridge. While a run streams to the page, each page tool call goes
 * out as a `tool_call` event; the page runs it against its own data and POSTs
 * the outcome to /api/agent/tool, which lands here and resumes the model.
 *
 * Runs live in this process's memory (one server instance). A call that gets no
 * answer in time, or whose page went away, resolves as a failure the model can
 * read and talk about, instead of hanging the turn.
 */

export const TOOL_TIMEOUT_MS = 15_000;

interface Pending {
  resolve: (r: PageResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** The student's answer to a question or an approval request. */
export type Decision = { kind: "answer"; answers: Record<string, string> } | { kind: "approve"; scope: "once" | "always" } | { kind: "deny"; reason?: string };

interface Waiting {
  resolve: (d: Decision) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface Run {
  token: string;
  emit: (e: AgentEvent) => void;
  pending: Map<string, Pending>;
  waiting: Map<string, Waiting>;
  closed: boolean;
}

const g = globalThis as { __nookRuns?: Map<string, Run> };
const runs: Map<string, Run> = (g.__nookRuns ??= new Map());

const rand = () => crypto.randomUUID().replace(/-/g, "");

/** Open a run: returns its id and the token the page must send with each result. */
export function openRun(emit: (e: AgentEvent) => void) {
  const runId = rand().slice(0, 16);
  const token = rand();
  runs.set(runId, { token, emit, pending: new Map(), waiting: new Map(), closed: false });
  return { runId, token };
}

/** End a run: anything still waiting fails (the page went away or the turn stopped). */
export function closeRun(runId: string, reason = "頁面已經關掉或停止了，沒有執行。") {
  const run = runs.get(runId);
  if (!run) return;
  run.closed = true;
  for (const [, p] of run.pending) {
    clearTimeout(p.timer);
    p.resolve({ ok: false, error: reason });
  }
  run.pending.clear();
  for (const [, w] of run.waiting) {
    clearTimeout(w.timer);
    w.resolve({ kind: "deny", reason: "學生離開了，沒有回答。" });
  }
  run.waiting.clear();
  runs.delete(runId);
}

export const DECISION_TIMEOUT_MS = 10 * 60_000;

/**
 * Wait for the student to answer a question or approve an action (the event that asks was already
 * sent). No answer in time, or the page went away: a denial the model can talk about.
 */
export function awaitDecision(runId: string, id: string, timeoutMs = DECISION_TIMEOUT_MS): Promise<Decision> {
  const run = runs.get(runId);
  if (!run || run.closed) return Promise.resolve({ kind: "deny", reason: "頁面已經關掉了。" });
  return new Promise<Decision>((resolve) => {
    const timer = setTimeout(() => {
      run.waiting.delete(id);
      resolve({ kind: "deny", reason: "學生一直沒有回答。" });
    }, timeoutMs);
    run.waiting.set(id, { resolve, timer });
  });
}

/** The student's decision from the page. False when the run, token or request is unknown. */
export function decide(runId: string, token: string, id: string, d: Decision): boolean {
  const run = runs.get(runId);
  if (!run || run.token !== token) return false;
  const w = run.waiting.get(id);
  if (!w) return false;
  clearTimeout(w.timer);
  run.waiting.delete(id);
  w.resolve(d);
  return true;
}

/** Ask the page to run a tool; resolves with what really happened, or a failure after the timeout. */
export function callPage(runId: string, id: string, name: string, input: unknown, timeoutMs = TOOL_TIMEOUT_MS): Promise<PageResult> {
  const run = runs.get(runId);
  if (!run || run.closed) return Promise.resolve({ ok: false, error: "頁面已經關掉了，沒有執行。" });
  return new Promise<PageResult>((resolve) => {
    const timer = setTimeout(() => {
      run.pending.delete(id);
      resolve({ ok: false, error: `頁面 ${Math.round(timeoutMs / 1000)} 秒內沒有回應，可能沒有執行。` });
    }, timeoutMs);
    run.pending.set(id, { resolve, timer });
    run.emit({ type: "tool_call", id, name, input });
  });
}

/** The page's answer to one call. False when the run, the token or the call is unknown (late, or not yours). */
export function deliver(runId: string, token: string, id: string, result: PageResult): boolean {
  const run = runs.get(runId);
  if (!run || run.token !== token) return false;
  const p = run.pending.get(id);
  if (!p) return false;
  clearTimeout(p.timer);
  run.pending.delete(id);
  p.resolve(result);
  return true;
}

/** for tests */
export const openRuns = () => runs.size;
