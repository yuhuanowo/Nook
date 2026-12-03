"use client";

import { useState } from "react";
import { create } from "zustand";
import { Check, Sparkles } from "lucide-react";
import { Badge, Button, EmptyState, cn } from "@yuhuanowo/yunui";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { ChatComposer, ChatMessage, ChatMessageList } from "@yuhuanowo/yunui/chat";
import type { AgentEvent } from "@/lib/agent/protocol";
import { runAction } from "./actions";
import { gatherContext } from "./context";

interface Msg {
  id: number;
  role: "user" | "assistant";
  text: string;
  did: string[];
  error?: boolean;
}

/** Conversation survives closing the panel (not reloads). */
const useChat = create<{ msgs: Msg[]; busy: boolean; set: (p: Partial<{ msgs: Msg[]; busy: boolean }>) => void }>()((set) => ({
  msgs: [],
  busy: false,
  set: (p) => set(p),
}));

const STARTERS = ["幫我排今晚的讀書計畫", "我讀不下去了", "考前一週該怎麼分配時間？", "來點適合專心的聲音"];
let seq = 0;
let abort: AbortController | null = null;

const patchLast = (fn: (m: Msg) => Msg) => {
  const list = useChat.getState().msgs;
  useChat.getState().set({ msgs: [...list.slice(0, -1), fn(list[list.length - 1])] });
};

/** Send one message to the companion (from the panel, or from ⌘K). */
export async function askCompanion(text: string) {
  const t = text.trim();
  const { set, busy } = useChat.getState();
  if (!t || busy) return;
  const history = [...useChat.getState().msgs, { id: ++seq, role: "user" as const, text: t, did: [] }];
  set({ msgs: [...history, { id: ++seq, role: "assistant", text: "", did: [] }], busy: true });
  const ac = new AbortController();
  abort = ac;
  try {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: history.filter((m) => m.text && !m.error).slice(-12).map((m) => ({ role: m.role, text: m.text.slice(0, 4000) })),
        context: await gatherContext(),
      }),
      signal: ac.signal,
    });
    if (!res.ok || !res.body) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      patchLast((m) => ({ ...m, text: error ?? "夥伴暫時連不上，等一下再試。", error: true }));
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
        if (e.type === "text") patchLast((m) => ({ ...m, text: m.text + e.delta }));
        if (e.type === "action") {
          const note = await runAction(e.action);
          if (note) patchLast((m) => ({ ...m, did: [...m.did, note] }));
        }
        if (e.type === "error") patchLast((m) => ({ ...m, text: m.text || e.message, error: !m.text }));
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") patchLast((m) => ({ ...m, text: m.text || "連線中斷了，再試一次。", error: !m.text }));
  } finally {
    set({ busy: false });
    abort = null;
  }
}

export function CompanionPanel() {
  const { msgs, busy, set } = useChat();
  const [draft, setDraft] = useState("");
  const send = (text: string) => {
    setDraft("");
    void askCompanion(text);
  };

  return (
    <div className={cn("flex flex-col", msgs.length > 0 ? "h-[min(540px,calc(100dvh-160px))]" : "")}>
      <PanelHeader
        title="讀書夥伴"
        action={
          msgs.length > 0 && !busy ? (
            <Button variant="ghost" size="sm" onClick={() => set({ msgs: [] })}>
              清除
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">看得到你的任務和計時</span>
          )
        }
      />
      <ChatMessageList
        className={msgs.length > 0 ? "min-h-0 flex-1" : ""}
        empty={
          <div className="flex flex-col gap-3 py-2">
            <EmptyState icon={<Sparkles className="size-5" />} title="今天想怎麼讀？" description="排計畫、拆任務、開始專注、換聲音，跟它說就好。" />
            <div className="flex flex-wrap justify-center gap-1.5">
              {STARTERS.map((s) => (
                <Button key={s} variant="secondary" size="sm" onClick={() => send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        }
      >
        {msgs.map((m) => (
          <ChatMessage key={m.id} role={m.role} name={m.role === "user" ? "你" : "夥伴"} density="compact">
            <p className={m.error ? "text-warning" : "whitespace-pre-wrap"}>{m.text || (busy ? "…" : "")}</p>
            {m.did.length > 0 && (
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {m.did.map((d, i) => (
                  <li key={i}>
                    <Badge variant="success" className="gap-1">
                      <Check className="size-3" />
                      {d}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </ChatMessage>
        ))}
      </ChatMessageList>
      <ChatComposer
        value={draft}
        onChange={setDraft}
        onSend={() => send(draft)}
        onStop={() => abort?.abort()}
        loading={busy}
        placeholder="跟夥伴說…"
        maxRows={4}
        labels={{ send: "送出", stop: "停止" }}
        className="mt-2"
      />
    </div>
  );
}
