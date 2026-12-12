"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AgentErrorCode, AgentEvent, AgentModel, AskChoice } from "@/lib/agent/protocol";
import { runAction } from "./actions";
import { gatherContext } from "./context";

/* Companion conversation state and transport — no UI, so ⌘K can ask without loading the chat panel. */

export interface ToolStep {
  id: string;
  name: string;
  status: "running" | "done" | "error" | "cancelled";
  input?: unknown;
  /** what it did on this page ("加了 2 項任務") */
  note?: string;
}

export type MsgState = "waiting" | "streaming" | "complete" | "error" | "cancelled";

export interface Msg {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** object URLs / data URLs of pictures sent with this message (not kept across reloads) */
  pics?: string[];
  // assistant only
  state?: MsgState;
  model?: string;
  startedAt?: number;
  thinking?: string;
  thinkingFrom?: number;
  thinkingMs?: number;
  tools?: ToolStep[];
  ask?: { data: AskChoice; toolId: string; answer?: string };
  retry?: number;
  error?: string;
  errorCode?: AgentErrorCode;
  stats?: { inputTokens: number; outputTokens: number; latencyMs: number; firstTokenMs: number | null };
  feedback?: "positive" | "negative";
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

/** Status the panel shows before anyone types. */
export interface CompanionStatus {
  enabled: boolean;
  needsLogin: boolean;
  limit: number | null;
  used: number | null;
  models?: AgentModel[];
  model?: string;
}

/** What the student lets the companion see (the composer's @ menu). Timer and scene always go. */
export const SOURCES = [
  { id: "tasks", label: "任務", description: "今天的任務與番茄數" },
  { id: "exams", label: "考試", description: "考試倒數" },
  { id: "notes", label: "專注筆記", description: "最近專注完寫下的話" },
  { id: "sounds", label: "音景", description: "正在播的環境音" },
] as const;
export type SourceId = (typeof SOURCES)[number]["id"];

interface ChatState {
  msgs: Msg[];
  busy: boolean;
  /** chosen model id ("" = the server's default) */
  model: string;
  deep: boolean;
  shared: SourceId[];
  set: (p: Partial<Omit<ChatState, "set">>) => void;
}

/** The conversation and the composer's choices survive reloads (pictures don't). */
export const useChat = create<ChatState>()(
  persist(
    (set) => ({
      msgs: [],
      busy: false,
      model: "",
      deep: false,
      shared: SOURCES.map((s) => s.id),
      set: (p) => set(p),
    }),
    {
      name: "nook.companion",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        model: s.model,
        deep: s.deep,
        shared: s.shared,
        msgs: s.msgs.slice(-40).map((m) => ({ ...m, pics: undefined, ...(m.state === "waiting" || m.state === "streaming" ? { state: "cancelled" as const } : {}) })),
      }),
      // v0 kept nothing; older shapes start fresh
      migrate: () => ({}),
    },
  ),
);

export const STARTERS = ["幫我排今晚的讀書計畫", "我讀不下去了", "考前一週該怎麼分配時間？", "來點適合專心的聲音"];

/** Slash commands: a ready-made start of a message. */
export const COMMANDS = [
  { id: "plan", label: "/計畫", description: "排今天剩下的時間", insertText: "幫我把今天剩下的時間排成番茄鐘計畫：" },
  { id: "split", label: "/拆任務", description: "把一件事拆成小任務加進清單", insertText: "幫我把這件事拆成任務加進清單：" },
  { id: "explain", label: "/解釋", description: "用簡單的話講懂一個觀念", insertText: "用簡單的話解釋：" },
  { id: "quiz", label: "/考我", description: "出幾題考你", insertText: "出 3 題考我，主題是：" },
  { id: "focus", label: "/專注", description: "直接開始一段專注", insertText: "開始一段 25 分鐘的專注" },
  { id: "sound", label: "/聲音", description: "換適合現在的音景", insertText: "換一組適合現在的音景" },
];

let seq = Date.now();
let abort: AbortController | null = null;

const patch = (id: number, fn: (m: Msg) => Msg) => {
  const { msgs, set } = useChat.getState();
  set({ msgs: msgs.map((m) => (m.id === id ? fn(m) : m)) });
};

/** Close the thinking clock the first time the answer moves on (text or a tool). */
const stopThinking = (m: Msg): Msg => (m.thinkingFrom && m.thinkingMs == null ? { ...m, thinkingMs: Date.now() - m.thinkingFrom } : m);

function upsertTool(m: Msg, step: Partial<ToolStep> & { id: string }): Msg {
  const tools = m.tools ?? [];
  const at = tools.findIndex((t) => t.id === step.id);
  if (at < 0) return { ...m, tools: [...tools, { name: "", status: "running", ...step } as ToolStep] };
  const prev = tools[at];
  const next = { ...prev, ...step, name: step.name || prev.name, input: step.input ?? prev.input };
  return { ...m, tools: tools.map((t, i) => (i === at ? next : t)) };
}

async function context() {
  const ctx = await gatherContext();
  const shared = new Set(useChat.getState().shared);
  for (const s of SOURCES) if (!shared.has(s.id)) delete ctx[s.id];
  return ctx;
}

/** Run one assistant turn for the conversation as it stands. */
async function respond(pics: Pic[] = []) {
  const { msgs, set, model, deep } = useChat.getState();
  const history = msgs.filter((m) => (m.role === "user" ? m.text : m.text && m.state !== "error")).slice(-12);
  const id = ++seq;
  set({ msgs: [...msgs, { id, role: "assistant", text: "", state: "waiting", startedAt: Date.now() }], busy: true });
  const ac = new AbortController();
  abort = ac;
  try {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: history.map((m) => ({ role: m.role, text: m.text.slice(0, 4000) })),
        context: await context(),
        ...(model ? { model } : {}),
        ...(deep ? { deep: true } : {}),
        ...(pics.length ? { images: pics.map((p) => ({ mediaType: p.mediaType, data: p.data })) } : {}),
      }),
      signal: ac.signal,
    });
    if (!res.ok || !res.body) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      patch(id, (m) => ({ ...m, state: "error", error: error ?? "夥伴暫時連不上，等一下再試。", errorCode: "failed" }));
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
        await handle(id, JSON.parse(line.slice(5)) as AgentEvent);
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") patch(id, (m) => ({ ...m, state: "error", error: "連線中斷了，再試一次。", errorCode: "failed" }));
  } finally {
    const aborted = ac.signal.aborted;
    patch(id, (m) => {
      const ended = stopThinking(m);
      const tools = ended.tools?.map((t) => (t.status === "running" ? { ...t, status: aborted ? ("cancelled" as const) : ("done" as const) } : t));
      if (m.state === "error") return { ...ended, tools };
      return { ...ended, tools, state: aborted ? "cancelled" : "complete" };
    });
    set({ busy: false });
    abort = null;
    window.dispatchEvent(new Event("nook:companion-turn"));
  }
}

async function handle(id: number, e: AgentEvent) {
  switch (e.type) {
    case "start":
      return patch(id, (m) => ({ ...m, model: e.model }));
    case "thinking":
      return patch(id, (m) => ({ ...m, state: "streaming", retry: undefined, thinking: (m.thinking ?? "") + e.delta, thinkingFrom: m.thinkingFrom ?? Date.now() }));
    case "text":
      return patch(id, (m) => ({ ...stopThinking(m), state: "streaming", retry: undefined, text: m.text + e.delta }));
    case "tool":
      return patch(id, (m) => upsertTool(stopThinking({ ...m, state: "streaming" }), { id: e.id, name: e.name, status: e.status, ...(e.input !== undefined ? { input: e.input } : {}) }));
    case "action": {
      const note = await runAction(e.action);
      return patch(id, (m) => upsertTool(m, { id: e.toolId, name: e.action.type, ...(note ? { note } : {}) }));
    }
    case "ask":
      return patch(id, (m) => ({ ...m, ask: { data: e.ask, toolId: e.toolId } }));
    case "retry":
      return patch(id, (m) => ({ ...m, retry: e.attempt }));
    case "stats":
      return patch(id, (m) => ({ ...m, stats: { inputTokens: e.inputTokens, outputTokens: e.outputTokens, latencyMs: e.latencyMs, firstTokenMs: e.firstTokenMs } }));
    case "error":
      return patch(id, (m) => ({ ...m, state: "error", error: e.message, errorCode: e.code }));
  }
}

/** Send one message to the companion (from the panel, or from ⌘K). */
export async function askCompanion(text: string, pics: Pic[] = []) {
  const t = text.trim() || (pics.length ? "看一下這張圖" : "");
  const { set, busy, msgs } = useChat.getState();
  if (!t || busy) return;
  set({ msgs: [...msgs, { id: ++seq, role: "user", text: t, pics: pics.map((p) => p.preview) }] });
  await respond(pics);
}

/** Ask again for the answer `id` (drops it and everything after it). */
export async function regenerate(id: number) {
  const { msgs, set, busy } = useChat.getState();
  const at = msgs.findIndex((m) => m.id === id);
  if (busy || at < 0) return;
  set({ msgs: msgs.slice(0, at) });
  await respond();
}

/** Answer a question the companion asked (ask_choice). */
export async function answerAsk(id: number, answer: string) {
  patch(id, (m) => (m.ask ? { ...m, ask: { ...m.ask, answer } } : m));
  if (answer) await askCompanion(answer);
}

export function abortCompanion() {
  abort?.abort();
}

export function newConversation() {
  abort?.abort();
  useChat.getState().set({ msgs: [], busy: false });
}
