"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { toast } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { sceneName } from "@/engines/scene/sprite/scenes";
import { useRoomPrefs } from "@/features/room/store";
import { useTimer } from "@/features/timer/store";
import { useSessionUser } from "@/lib/auth/session-client";
import type { AgentEvent, AgentModel, Approval, AskQuestion, NowBlock, Step, StoredMessage, ThreadSummary } from "@/lib/agent/protocol";
import type { ShareId } from "@/lib/agent/tool-specs";
import { tr } from "@/i18n/translator";
import { routeLocal } from "./local-router";
import { runPageTool, undoStep } from "./page-tools";

/* The companion's threads and the transport for one turn. No UI, so ⌘K can ask without loading the sheet. */

export type LiveState = "waiting" | "streaming";
export interface ChatMsg extends StoredMessage {
  /** this browser's own view while a turn streams */
  live?: LiveState;
  startedAt?: number;
  retry?: number;
  /** the gateway's error status on the retry ("524") */
  retryStatus?: number;
  /** when the last event of this live reply arrived (a long silence = the gateway is slow) */
  lastEventAt?: number;
  notice?: string;
  /** picture previews sent with a user message (this device only) */
  previews?: string[];
}

export interface Pic {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  data: string;
  preview: string;
  name: string;
}

/** Shrink a picture in the browser (longest side 1280 px, JPEG) before it goes anywhere. */
export async function readPicture(file: File): Promise<Pic> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.82);
  return { mediaType: "image/jpeg", data: url.slice(url.indexOf(",") + 1), preview: url, name: file.name };
}

/** Status the sheet shows before anyone types. */
export interface CompanionStatus {
  enabled: boolean;
  needsLogin: boolean;
  limit: number | null;
  used: number | null;
  models?: AgentModel[];
  model?: string;
  fastModel?: string;
  search?: string | null;
}

/** What the companion can be shown about the page; its words are in the `companion` catalogue (share.<id>). */
export const SHARES: { id: ShareId }[] = [{ id: "tasks" }, { id: "exams" }, { id: "sessions" }, { id: "room" }];

export type Permission = "ask" | "auto" | "plan";
export type NudgeLevel = "quiet" | "sometimes" | "often";

interface LocalThread {
  title: string;
  updatedAt: number;
  messages: StoredMessage[];
  /** the signed session handle (signed out) */
  session?: string;
}

interface ChatState {
  threadId: string;
  /** signed in: from the server; signed out: this browser's threads */
  threads: ThreadSummary[];
  /** signed out threads, and a cache of signed-in ones so the sheet opens instantly */
  local: Record<string, LocalThread>;
  msgs: ChatMsg[];
  busy: boolean;
  model: string;
  deep: boolean;
  share: ShareId[];
  permission: Permission;
  nudgeLevel: NudgeLevel;
  /** the panel's height the student dragged to (px), null = the default */
  panelH: number | null;
  /** the turn in flight on this device */
  run: { runId: string; token: string } | null;
  /** a nudge waiting by the dock icon */
  bubble: { id: string; text: string; label: string; action?: { label: string; command: string } } | null;
  set: (p: Partial<Omit<ChatState, "set">>) => void;
}

const newId = () => crypto.randomUUID();

export const useChat = create<ChatState>()(
  persist(
    (set) => ({
      threadId: newId(),
      threads: [],
      local: {},
      msgs: [],
      busy: false,
      model: "",
      deep: false,
      share: ["tasks", "exams", "sessions", "room"],
      permission: "ask",
      nudgeLevel: "sometimes",
      panelH: null,
      run: null,
      bubble: null,
      set: (p) => set(p),
    }),
    {
      name: "nook.companion.v2",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        threadId: s.threadId,
        threads: s.threads,
        local: trimLocal(s.local),
        model: s.model,
        deep: s.deep,
        share: s.share,
        permission: s.permission,
        nudgeLevel: s.nudgeLevel,
        panelH: s.panelH,
      }),
      onRehydrateStorage: () => (s) => {
        if (s) s.msgs = s.local[s.threadId]?.messages ?? [];
      },
    },
  ),
);

function trimLocal(local: Record<string, LocalThread>) {
  const keep = Object.entries(local)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, 20);
  return Object.fromEntries(keep.map(([k, v]) => [k, { ...v, messages: v.messages.slice(-60) }]));
}

const signedIn = () => !!useSessionUser.getState().user;

/** Keep this thread's local copy in step with what's shown. */
export const saveThread = (threadId?: string) => save(threadId);
function save(threadId = useChat.getState().threadId) {
  const { msgs, local, threads } = useChat.getState();
  const title = local[threadId]?.title || threads.find((t) => t.id === threadId)?.title || "";
  const messages: StoredMessage[] = msgs.filter((m) => !m.live).map((m) => ({ id: m.id, role: m.role, text: m.text, createdAt: m.createdAt, data: m.data }));
  if (!messages.length) return;
  useChat.getState().set({ local: { ...local, [threadId]: { ...local[threadId], title, updatedAt: Date.now(), messages } } });
}

const patch = (id: string, fn: (m: ChatMsg) => ChatMsg) => useChat.getState().set({ msgs: useChat.getState().msgs.map((m) => (m.id === id ? fn(m) : m)) });

function upsertStep(m: ChatMsg, s: Step): ChatMsg {
  const steps = m.data.steps ?? [];
  const at = steps.findIndex((x) => x.id === s.id);
  return { ...m, data: { ...m.data, steps: at < 0 ? [...steps, s] : steps.map((x, i) => (i === at ? { ...x, ...s } : x)) } };
}

/** The "now" every message carries. */
export function nowBlock(): NowBlock {
  const t = useTimer.getState();
  const remaining = t.status === "running" && t.endsAt ? t.endsAt - Date.now() : t.remainingMs;
  const d = new Date();
  return {
    // i18n: keep (context the model reads; the reply language is set by the prompt, not by this line)
    now: `${d.toLocaleString("zh-TW", { hour12: false })}（週${"日一二三四五六"[d.getDay()]}）`,
    tz: -d.getTimezoneOffset(),
    page: useRoomPrefs.getState().mode,
    scene: sceneName(useBridge.getState().sceneId),
    timer: { phase: t.phase, status: t.status, remainingMin: Math.round(remaining / 60_000) },
    lang: useRoomPrefs.getState().lang,
  };
}

let abort: AbortController | null = null;

async function post(path: string, body: unknown) {
  return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

/** Send one message (from the sheet, a suggestion, or ⌘K). Obvious commands run here without the model. */
export async function askCompanion(text: string, pics: Pic[] = []) {
  const t = text.trim() || (pics.length ? tr("companion")("chat.lookAtImage") : "");
  const st = useChat.getState();
  if (!t || st.busy) return;
  const local = pics.length ? null : routeLocal(t);
  if (local) return runLocal(t, local);
  await turn(t, pics);
}

async function runLocal(text: string, route: NonNullable<ReturnType<typeof routeLocal>>) {
  const { msgs, set, threadId } = useChat.getState();
  const id = newId();
  const done = await route.run();
  set({ msgs: [...msgs, { id: newId(), role: "user", text, createdAt: Date.now(), data: {} }, { id, role: "local", text: done, createdAt: Date.now(), data: {} }] });
  save();
  // into the thread (and the live session) so the companion knows; no model turn, no quota
  void post("/api/agent", { threadId, message: { id, text }, local: done, now: nowBlock(), share: st().share });
}
const st = () => useChat.getState();

async function turn(text: string, pics: Pic[] = []) {
  const s = st();
  const userMsg: ChatMsg = { id: newId(), role: "user", text, createdAt: Date.now(), data: pics.length ? { pics: pics.length } : {}, previews: pics.map((p) => p.preview) };
  const replyId = `pending-${newId()}`;
  const history = s.msgs.filter((m) => (m.role === "user" || m.role === "assistant") && m.text).slice(-24);
  s.set({ msgs: [...s.msgs, userMsg, { id: replyId, role: "assistant", text: "", createdAt: Date.now(), data: {}, live: "waiting", startedAt: Date.now(), lastEventAt: Date.now() }], busy: true });
  const ac = new AbortController();
  abort = ac;
  let id = replyId;
  try {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        threadId: s.threadId,
        message: { id: userMsg.id, text },
        ...(signedIn() ? {} : { history: history.map((m) => ({ role: m.role, text: m.text.slice(0, 6000) })), session: s.local[s.threadId]?.session }),
        ...(pics.length ? { images: pics.map((p) => ({ mediaType: p.mediaType, data: p.data })) } : {}),
        now: nowBlock(),
        share: s.share,
        ...(s.model ? { model: s.model } : {}),
        ...(s.deep ? { deep: true } : {}),
        permission: s.permission,
      }),
      signal: ac.signal,
    });
    if (!res.ok || !res.body) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      patch(id, (m) => ({ ...m, live: undefined, data: { ...m.data, state: "error", error: error ?? tr("companion")("chat.unreachable"), errorCode: "failed" } }));
      return;
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 2);
        if (!line.startsWith("data:")) continue;
        const e = JSON.parse(line.slice(5)) as AgentEvent;
        if (e.type === "start") {
          // the server's id for the reply (the thread keeps it, other devices see it)
          const was = id;
          id = e.messageId;
          patch(was, (m) => ({ ...m, id, data: { ...m.data, model: e.model } }));
          st().set({ run: { runId: e.runId, token: e.token } });
          if (e.session) st().set({ local: { ...st().local, [st().threadId]: { ...(st().local[st().threadId] ?? { title: "", updatedAt: Date.now(), messages: [] }), session: e.session } } });
        } else await handle(id, e);
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") patch(id, (m) => ({ ...m, data: { ...m.data, state: "error", error: tr("companion")("chat.connectionLost"), errorCode: "failed" } }));
  } finally {
    const aborted = ac.signal.aborted;
    patch(id, (m) => ({
      ...m,
      live: undefined,
      data: {
        ...m.data,
        state: m.data.state === "error" ? "error" : aborted ? "cancelled" : "complete",
        steps: m.data.steps?.map((x) => (x.status === "running" ? { ...x, status: aborted ? "cancelled" : "done" } : x)),
      },
    }));
    // a later turn may already have started (the answer finished before its suggestion arrived)
    if (abort === ac) {
      st().set({ busy: false, run: null });
      abort = null;
    }
    save();
    window.dispatchEvent(new Event("nook:companion-turn"));
  }
}

async function handle(id: string, e: AgentEvent) {
  // every event shows the gateway is answering; a long gap is shown as "slow", not as thinking
  patch(id, (m) => (m.live ? { ...m, lastEventAt: Date.now() } : m));
  switch (e.type) {
    case "thinking":
      return patch(id, (m) => ({ ...m, live: "streaming", retry: undefined, data: { ...m.data, thinking: (m.data.thinking ?? "") + e.delta, thinkingMs: undefined } }));
    case "text":
      return patch(id, (m) => ({ ...m, live: "streaming", retry: undefined, text: m.text + e.delta }));
    case "step":
      return patch(id, (m) => upsertStep({ ...m, live: "streaming" }, e.step));
    case "tool_call": {
      const run = st().run;
      const result = await runPageTool(e.name, e.input);
      if (run) await post("/api/agent/tool", { ...run, id: e.id, result }).catch(() => {});
      return;
    }
    case "ask":
      return patch(id, (m) => ({ ...m, data: { ...m.data, ask: { id: e.id, questions: e.questions } } }));
    case "approval":
      return patch(id, (m) => ({ ...m, data: { ...m.data, approvals: [...(m.data.approvals ?? []), e.approval] } }));
    case "todos":
      return patch(id, (m) => ({ ...m, data: { ...m.data, todos: e.todos } }));
    case "sources":
      return patch(id, (m) => ({ ...m, data: { ...m.data, sources: e.sources } }));
    case "job":
      window.dispatchEvent(new CustomEvent("nook:job-started", { detail: e.job }));
      return patch(id, (m) => ({ ...m, data: { ...m.data, jobs: [...(m.data.jobs ?? []).filter((j) => j.id !== e.job.id), e.job] } }));
    case "artifact":
      return patch(id, (m) => ({ ...m, data: { ...m.data, artifacts: [...(m.data.artifacts ?? []).filter((a) => a.id !== e.artifact.id), e.artifact] } }));
    case "retry":
      return patch(id, (m) => ({ ...m, retry: e.attempt, retryStatus: e.status }));
    case "notice":
      return patch(id, (m) => ({ ...m, notice: e.text }));
    case "stats":
      return patch(id, (m) => ({ ...m, data: { ...m.data, stats: e.stats, ...(e.costUsd != null ? { costUsd: e.costUsd } : {}) } }));
    case "complete":
      // the answer is done: the student can talk again while a suggestion may still arrive
      st().set({ busy: false });
      abort = null;
      save();
      return patch(id, (m) => ({
        ...m,
        live: undefined,
        data: { ...m.data, state: m.data.state ?? "complete", thinkingMs: m.data.thinkingMs ?? (m.data.thinking ? Date.now() - (m.startedAt ?? Date.now()) : undefined) },
      }));
    case "suggestion":
      return patch(id, (m) => ({ ...m, data: { ...m.data, suggestions: [...(m.data.suggestions ?? []), e.text] } }));
    case "title": {
      const s = st();
      s.set({
        threads: s.threads.some((t) => t.id === e.threadId)
          ? s.threads.map((t) => (t.id === e.threadId ? { ...t, title: e.title } : t))
          : [{ id: e.threadId, title: e.title, updatedAt: Date.now() }, ...s.threads],
      });
      s.set({ local: { ...s.local, [e.threadId]: { ...(s.local[e.threadId] ?? { updatedAt: Date.now(), messages: [] }), title: e.title } } });
      return;
    }
    case "error":
      return patch(id, (m) => ({ ...m, data: { ...m.data, state: "error", error: e.message, errorCode: e.code } }));
  }
}

/* ---------------- answers, approvals, undo ---------------- */

export async function answerAsk(msgId: string, answers: Record<string, string> | null) {
  const run = st().run;
  patch(msgId, (m) => (m.data.ask ? { ...m, data: { ...m.data, ask: { ...m.data.ask, ...(answers ? { answers } : { dismissed: true }) } } } : m));
  const ask = st().msgs.find((m) => m.id === msgId)?.data.ask;
  if (!run || !ask) return;
  // i18n: keep (a reason the server records for the model, not shown to the student)
  await post("/api/agent/decision", { ...run, id: ask.id, decision: answers ? { kind: "answer", answers } : { kind: "deny", reason: "學生先不回答" } });
}

export async function decideApproval(msgId: string, approval: Approval, decision: "once" | "always" | "deny") {
  const run = st().run;
  patch(msgId, (m) => ({ ...m, data: { ...m.data, approvals: (m.data.approvals ?? []).map((a) => (a.id === approval.id ? { ...a, decision } : a)) } }));
  if (!run) return;
  await post("/api/agent/decision", { ...run, id: approval.id, decision: decision === "deny" ? { kind: "deny" } : { kind: "approve", scope: decision } });
}

/** One answer for several pending requests (parallel calls of the same tool): each still gets its own decision on the server. */
export async function decideApprovals(msgId: string, list: Approval[], decision: "once" | "always" | "deny") {
  const run = st().run;
  const ids = new Set(list.map((a) => a.id));
  patch(msgId, (m) => ({ ...m, data: { ...m.data, approvals: (m.data.approvals ?? []).map((a) => (ids.has(a.id) ? { ...a, decision } : a)) } }));
  if (!run) return;
  await Promise.all(list.map((a) => post("/api/agent/decision", { ...run, id: a.id, decision: decision === "deny" ? { kind: "deny" } : { kind: "approve", scope: decision } })));
}

export async function undo(msgId: string, step: Step) {
  if (!step.undo || step.undone) return;
  try {
    const note = await undoStep(step.undo);
    patch(msgId, (m) => ({ ...m, data: { ...m.data, steps: (m.data.steps ?? []).map((s) => (s.id === step.id ? { ...s, undone: true } : s)) } }));
    toast.success(tr("companion")("chat.undone"), note);
    save();
    if (signedIn()) void patchStored(st().threadId, msgId, { undone: step.id });
  } catch {
    toast.error(tr("companion")("chat.undoFailed"));
  }
}

export function setFeedback(msgId: string, feedback: "positive" | "negative") {
  patch(msgId, (m) => ({ ...m, data: { ...m.data, feedback } }));
  save();
  if (signedIn()) void patchStored(st().threadId, msgId, { feedback });
}

/** Ask again: the same question once more, in the same session. */
export async function regenerate(msgId: string) {
  const msgs = st().msgs;
  const at = msgs.findIndex((m) => m.id === msgId);
  const q = msgs
    .slice(0, at)
    .reverse()
    .find((m) => m.role === "user");
  if (q && !st().busy) await turn(`${tr("companion")("chat.retryQuestion")}${q.text}`);
}

export function abortCompanion() {
  abort?.abort();
}

/* ---------------- threads ---------------- */

export function newConversation() {
  abort?.abort();
  st().set({ threadId: newId(), msgs: [], busy: false, run: null });
}

export async function openThread(id: string) {
  if (st().busy) return;
  const cached = st().local[id]?.messages ?? [];
  st().set({ threadId: id, msgs: cached });
  if (signedIn()) await refreshThread();
}

/** Fetch the current thread from the server (another device may have added to it). */
export async function refreshThread() {
  const { threadId, busy } = st();
  if (!signedIn() || busy) return;
  const r = await fetch(`/api/agent/threads/${threadId}`).catch(() => null);
  if (!r?.ok) return;
  const j = (await r.json()) as { thread: { title: string; busy: boolean } | null; messages: StoredMessage[] };
  if (st().threadId !== threadId || st().busy) return;
  if (!j.thread) return;
  const now = st().msgs;
  // what this device just added and the server doesn't have yet stays (a local command still being recorded)
  const known = new Set(j.messages.map((m) => m.id));
  const lastAt = j.messages.at(-1)?.createdAt ?? 0;
  // (a reply that ended in an error the server never recorded stays too: a long turn must not quietly vanish from the thread)
  const pending = now.filter((m) => !known.has(m.id) && m.createdAt >= lastAt - 5_000 && (Date.now() - m.createdAt < 60_000 || m.data.state === "error"));
  const next: ChatMsg[] = [...j.messages.map((m) => ({ ...m, previews: now.find((x) => x.id === m.id)?.previews })), ...pending];
  const same = now.length === next.length && now.every((m, i) => m.id === next[i].id && m.text === next[i].text && JSON.stringify(m.data) === JSON.stringify(next[i].data));
  if (!same) st().set({ msgs: next });
  save(threadId);
}

export async function loadThreads() {
  if (!signedIn()) {
    const local = st().local;
    st().set({
      threads: Object.entries(local)
        .map(([id, t]) => ({ id, title: t.title || t.messages.find((m) => m.role === "user")?.text.slice(0, 20) || tr("companion")("chat.untitled"), updatedAt: t.updatedAt }))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    });
    return;
  }
  const r = await fetch(`/api/agent/threads?tz=${-new Date().getTimezoneOffset()}`).catch(() => null);
  if (r?.ok) st().set({ threads: ((await r.json()) as { threads: ThreadSummary[] }).threads });
}

export async function deleteThread(id: string) {
  const s = st();
  const rest = Object.fromEntries(Object.entries(s.local).filter(([k]) => k !== id));
  s.set({ local: rest, threads: s.threads.filter((t) => t.id !== id) });
  if (s.threadId === id) newConversation();
  if (signedIn()) await fetch(`/api/agent/threads/${id}`, { method: "DELETE" }).catch(() => {});
}

/** "Branch from here": a new thread that continues from one of the companion's replies. */
export async function branchFrom(msgId: string) {
  const r = await post(`/api/agent/threads/${st().threadId}/fork`, { messageId: msgId }).catch(() => null);
  const j = r ? ((await r.json().catch(() => ({}))) as { threadId?: string; error?: string }) : {};
  if (!j.threadId) return toast.error(tr("companion")("chat.branchFailed"), j.error);
  await loadThreads();
  await openThread(j.threadId);
  toast.success(tr("companion")("chat.branched"));
}

export type { AskQuestion };

/**
 * Change a stored reply (undo, feedback). The server saves a reply a few seconds after it ends
 * (it waits for the suggested follow-up), so an early change retries until the reply is there.
 */
async function patchStored(threadId: string, msgId: string, body: object) {
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`/api/agent/threads/${threadId}/messages/${msgId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r || r.status !== 404) return;
    await new Promise((ok) => setTimeout(ok, 1500));
  }
}
