"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { toast } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { sceneName } from "@/engines/scene/sprite/scenes";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useTimer } from "@/features/timer/store";
import { useSessionUser } from "@/lib/auth/session-client";
import type { AgentEvent, AgentModel, Approval, NowBlock, Step, StoredMessage, ThreadSummary } from "@/lib/agent/protocol";
import { BUILT_INS, builtIn } from "@/lib/agent/commands";
import { DEFAULT_THINK, type ThinkLevel } from "@/lib/agent/think";
import type { ShareId } from "@/lib/agent/tool-specs";
import { readCache } from "@/lib/cache";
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
  /** when the reply ended on this page (a slow one started long before) */
  endedAt?: number;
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
  /** how much it thinks before answering */
  think: ThinkLevel;
  share: ShareId[];
  permission: Permission;
  nudgeLevel: NudgeLevel;
  /** the panel's height the student dragged to (px), null = the default */
  panelH: number | null;
  /** the turn in flight on this device */
  run: { runId: string; token: string } | null;
  /** the server is still working on this thread without a page streaming it (it went on after the page left) */
  running: boolean;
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
      think: DEFAULT_THINK,
      share: ["tasks", "exams", "sessions", "room"],
      permission: "ask",
      nudgeLevel: "sometimes",
      panelH: null,
      run: null,
      running: false,
      bubble: null,
      set: (p) => set(p),
    }),
    {
      name: "nook.companion.v2",
      storage: createJSONStorage(() => localStorage),
      // 1: thinking has levels and is on by default; the switch stored before was off unless someone turned it on
      version: 1,
      migrate: (stored, version) => (version < 1 ? { ...(stored as Partial<ChatState>), think: DEFAULT_THINK } : stored) as ChatState,
      partialize: (s) => ({
        threadId: s.threadId,
        threads: s.threads,
        local: trimLocal(s.local),
        model: s.model,
        think: s.think,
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

/** A page tool's answer back to the running turn. The turn waits for it (until its own time-out), so a dropped
 *  request is tried again; 410 means the turn is over and nobody is waiting. */
async function sendToolResult(body: { id: string; result: unknown } & Record<string, unknown>) {
  for (let i = 0; i < 3; i++) {
    const r = await post("/api/agent/tool", body).catch(() => null);
    if (r && (r.ok || r.status === 410 || r.status === 400)) return;
    await new Promise((ok) => setTimeout(ok, 500 * 2 ** i));
  }
  console.warn("[nook] the companion's tool result did not reach the server; the turn will time out waiting for it");
}

/** Send one message (from the sheet, a suggestion, or ⌘K). Obvious commands run here without the model. */
/** A document attached in the chat: already in the student's folder (資料夾), read there by the companion. */
export type AttachedFile = { id: string; name: string };

export async function askCompanion(text: string, pics: Pic[] = [], files: AttachedFile[] = []) {
  const t = text.trim() || (files.length ? tr("companion")("chat.readThisFile") : pics.length ? tr("companion")("chat.lookAtImage") : "");
  const st = useChat.getState();
  if (!t || st.busy || st.running) return;
  const own = builtIn(t);
  if (own?.id === "clear") return newConversation();
  if (own?.id === "usage") return useRoomUi.getState().setSettings(true, "account");
  if (own?.id === "help") return runLocal(t, { run: async () => helpText() });
  if (own?.id === "compact" || own?.id === "context") {
    if (!st.msgs.some((m) => m.role === "assistant")) return runLocal(t, { run: async () => tr("companion")("chat.nothingYet") });
    return turn(t);
  }
  const local = pics.length || files.length ? null : routeLocal(t);
  if (local) return runLocal(t, local);
  await turn(t, pics, files);
}

/** What "/" can do here: these commands, Nook's skills and one's own. */
function helpText() {
  const c = tr("companion") as unknown as (k: string) => string;
  const line = (id: string) => `- \`${c(`sheet.commands.${id}.label`)}\` ${c(`sheet.commands.${id}.description`)}`;
  const mine = (readCache<{ skills: { name: string; description: string; enabled: boolean; manual?: boolean }[] }>("account.companion-skills.v1")?.skills ?? []).filter(
    (s) => s.enabled && s.manual !== false,
  );
  return [c("chat.help"), ...["plan", "split", "quiz", "explain", "review", ...BUILT_INS].map(line), ...mine.map((s) => `- \`/${s.name}\` ${s.description.slice(0, 80)}`)].join("\n");
}

async function runLocal(text: string, route: NonNullable<ReturnType<typeof routeLocal>>) {
  const { msgs, set, threadId } = useChat.getState();
  const id = newId();
  const done = await route.run();
  set({ msgs: [...msgs, { id: newId(), role: "user", text, createdAt: Date.now(), data: {} }, { id, role: "local", text: done, createdAt: Date.now(), data: {} }] });
  save();
  // into the thread (and the live session) so the companion knows; no model turn, no quota
  void post("/api/agent", { threadId, message: { id, text }, local: done.slice(0, 200), now: nowBlock(), share: st().share });
}
const st = () => useChat.getState();

async function turn(text: string, pics: Pic[] = [], files: AttachedFile[] = []) {
  const s = st();
  const userMsg: ChatMsg = {
    id: newId(),
    role: "user",
    text,
    createdAt: Date.now(),
    data: { ...(pics.length ? { pics: pics.length } : {}), ...(files.length ? { files } : {}) },
    previews: pics.map((p) => p.preview),
  };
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
        ...(files.length ? { files } : {}),
        now: nowBlock(),
        share: s.share,
        ...(s.model ? { model: s.model } : {}),
        think: s.think,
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
    // signed in, a lost stream (tab closed, phone asleep, network blip) doesn't stop the work: the server goes on
    if ((err as Error).name !== "AbortError" && !signedIn()) patch(id, (m) => ({ ...m, data: { ...m.data, state: "error", error: tr("companion")("chat.connectionLost"), errorCode: "failed" } }));
  } finally {
    const aborted = ac.signal.aborted;
    const ended = completed.has(id);
    completed.delete(id);
    // the stream ended before the turn did, and nobody pressed stop: it is going on on the server
    const background = signedIn() && !ended && !stopping;
    stopping = false;
    patch(id, (m) => ({
      ...m,
      live: undefined,
      endedAt: m.endedAt ?? Date.now(),
      data: {
        ...m.data,
        state: m.data.state === "error" ? "error" : background ? "background" : aborted ? "cancelled" : "complete",
        steps: m.data.steps?.map((x) => (x.status === "running" ? { ...x, status: background ? "running" : aborted ? "cancelled" : "done" } : x)),
      },
    }));
    if (background) {
      st().set({ running: true });
      watchBackground();
    }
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
    case "retract":
      return patch(id, (m) => ({ ...m, text: "" }));
    case "step":
      return patch(id, (m) => upsertStep({ ...m, live: "streaming" }, e.step));
    case "tool_call": {
      const run = st().run;
      const result = await runPageTool(e.name, e.input);
      if (run) await sendToolResult({ ...run, id: e.id, result });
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
      completed.add(id);
      // the answer is done: the student can talk again while a suggestion may still arrive
      st().set({ busy: false });
      abort = null;
      save();
      return patch(id, (m) => ({
        ...m,
        live: undefined,
        endedAt: Date.now(),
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

/** A decision on its way to the turn that waits for it (up to ten minutes): a dropped request is tried again. False: it never got there. */
async function sendDecision(body: { id: string; decision: unknown } & Record<string, unknown>) {
  for (let i = 0; i < 3; i++) {
    const r = await post("/api/agent/decision", body).catch(() => null);
    // 410 / 400: the turn is over, or the request makes no sense: trying again changes nothing
    if (r && (r.ok || r.status === 410 || r.status === 400)) return true;
    await new Promise((ok) => setTimeout(ok, 500 * 2 ** i));
  }
  toast.error(tr("companion")("chat.connectionLost"));
  return false;
}

export async function answerAsk(msgId: string, answers: Record<string, string> | null) {
  const run = st().run;
  patch(msgId, (m) => (m.data.ask ? { ...m, data: { ...m.data, ask: { ...m.data.ask, ...(answers ? { answers } : { dismissed: true }) } } } : m));
  const ask = st().msgs.find((m) => m.id === msgId)?.data.ask;
  if (!run || !ask) return;
  // i18n: keep (a reason the server records for the model, not shown to the student)
  const sent = await sendDecision({ ...run, id: ask.id, decision: answers ? { kind: "answer", answers } : { kind: "deny", reason: "學生先不回答" } });
  // the card opens again, to be answered once more
  if (!sent) patch(msgId, (m) => (m.data.ask ? { ...m, data: { ...m.data, ask: { ...m.data.ask, answers: undefined, dismissed: undefined } } } : m));
}

/** One answer for several pending requests (parallel calls of the same tool): each still gets its own decision on the server. */
export async function decideApprovals(msgId: string, list: Approval[], decision: "once" | "always" | "deny") {
  const run = st().run;
  const ids = new Set(list.map((a) => a.id));
  patch(msgId, (m) => ({ ...m, data: { ...m.data, approvals: (m.data.approvals ?? []).map((a) => (ids.has(a.id) ? { ...a, decision } : a)) } }));
  if (!run) return;
  const sent = await Promise.all(list.map((a) => sendDecision({ ...run, id: a.id, decision: decision === "deny" ? { kind: "deny" } : { kind: "approve", scope: decision } })));
  const lost = new Set(list.filter((_, i) => !sent[i]).map((a) => a.id));
  if (lost.size) patch(msgId, (m) => ({ ...m, data: { ...m.data, approvals: (m.data.approvals ?? []).map((a) => (lost.has(a.id) ? { ...a, decision: undefined } : a)) } }));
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

// replies whose stream said "complete" (one that just stops without it went on in the background)
const completed = new Set<string>();
// the stop button was pressed: the stream's end is a stop, not the page leaving
let stopping = false;

/** The stop button: stops the work on the server too (closing the page no longer does), then the stream. */
export function abortCompanion() {
  stopping = !!abort;
  if (signedIn()) void post("/api/agent/stop", { threadId: st().threadId }).then(() => (st().running ? refreshThread() : undefined));
  abort?.abort();
}

// while the server works on without a page, look again every few seconds (the sheet's own refresh is slower)
let watchTimer: ReturnType<typeof setTimeout> | null = null;
function watchBackground() {
  if (watchTimer) return;
  watchTimer = setTimeout(() => {
    watchTimer = null;
    void refreshThread();
  }, 4000);
}

/* ---------------- threads ---------------- */

export function newConversation() {
  abort?.abort();
  st().set({ threadId: newId(), msgs: [], busy: false, running: false, run: null });
}

export async function openThread(id: string) {
  if (st().busy) return;
  const cached = st().local[id]?.messages ?? [];
  st().set({ threadId: id, msgs: cached, running: false });
  if (signedIn()) await refreshThread();
}

/**
 * What this page shows and the server doesn't have yet, which a refresh must keep: a local command still being recorded,
 * a reply that has just ended (the server saves it some seconds later: it waits for the suggested follow-up), a reply that
 * ended in an error the server never recorded, and one going on in the background while the server says it is working.
 * How long ago a reply *started* says nothing: a slow one ended only now.
 */
export function unsaved(now: ChatMsg[], stored: StoredMessage[], running: boolean, at = Date.now()): ChatMsg[] {
  const known = new Set(stored.map((m) => m.id));
  const lastAt = stored.at(-1)?.createdAt ?? 0;
  return now.filter((m) => {
    if (known.has(m.id)) return false;
    if (m.data.state === "background") return running;
    return Math.max(m.createdAt, m.endedAt ?? 0) >= lastAt - 5_000 && (at - Math.max(m.createdAt, m.endedAt ?? 0) < 60_000 || m.data.state === "error");
  });
}

/** Fetch the current thread from the server (another device may have added to it). */
export async function refreshThread() {
  const { threadId, busy } = st();
  if (!signedIn() || busy) return;
  const r = await fetch(`/api/agent/threads/${threadId}`).catch(() => null);
  if (!r?.ok) return;
  const j = (await r.json()) as { thread: { title: string; busy: boolean } | null; messages: StoredMessage[] };
  if (st().threadId !== threadId || st().busy) return;
  // not on the server (a new conversation, or deleted on another device): nothing can be running there. Left as it
  // was, `running` from the thread before kept the composer on its stop button for good.
  if (!j.thread) return void (st().running && st().set({ running: false }));
  const running = j.thread.busy;
  if (running !== st().running) st().set({ running });
  if (running) watchBackground();
  const now = st().msgs;
  const pending = unsaved(now, j.messages, running);
  const next: ChatMsg[] = [...j.messages.map((m) => ({ ...m, previews: now.find((x) => x.id === m.id)?.previews })), ...pending];
  // working on it with no reply here yet (this page was reloaded, or it's another device): say so where the reply will be
  if (running && next.at(-1)?.role === "user")
    next.push({ id: `background-${threadId}`, role: "assistant", text: "", createdAt: Date.now(), data: { state: "background", ...(st().model ? { model: st().model } : {}) } });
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
  if (!signedIn()) return;
  const r = await fetch(`/api/agent/threads/${id}`, { method: "DELETE" }).catch(() => null);
  if (r?.ok || r?.status === 404) return;
  // the server still has it: put it back in the list (it would come back on the next load anyway) and say so
  st().set({ local: { ...st().local, ...(s.local[id] ? { [id]: s.local[id] } : {}) }, threads: s.threads });
  throw new Error(tr("companion")("threads.deleteFailed"));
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
