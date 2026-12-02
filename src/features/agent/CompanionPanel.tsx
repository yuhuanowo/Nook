"use client";

import { useRef, useState } from "react";
import { create } from "zustand";
import { Check } from "lucide-react";
import { Button } from "@yuhuanowo/yunui";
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

export function CompanionPanel() {
  const { msgs, busy, set } = useChat();
  const [draft, setDraft] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const patchLast = (fn: (m: Msg) => Msg) => {
    const list = useChat.getState().msgs;
    set({ msgs: [...list.slice(0, -1), fn(list[list.length - 1])] });
  };

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setDraft("");
    const history = [...useChat.getState().msgs, { id: ++seq, role: "user" as const, text: t, did: [] }];
    set({ msgs: [...history, { id: ++seq, role: "assistant", text: "", did: [] }], busy: true });
    const ac = new AbortController();
    abortRef.current = ac;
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
      abortRef.current = null;
    }
  };

  return (
    <div className="flex h-[min(560px,calc(100dvh-180px))] flex-col">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-lg font-bold tracking-tight">讀書夥伴</h2>
        {msgs.length > 0 && !busy && (
          <Button variant="ghost" size="sm" onClick={() => set({ msgs: [] })} className="text-white/55">
            清除對話
          </Button>
        )}
      </div>
      <ChatMessageList
        className="min-h-0 flex-1"
        empty={
          <div className="flex h-full flex-col justify-end gap-2 pb-2">
            <p className="text-[13px] leading-relaxed text-white/55">
              它看得到你今天的任務、計時和考試倒數，可以幫你排計畫、加任務、開始專注、換聲音。
            </p>
            <div className="flex flex-wrap gap-1.5">
              {STARTERS.map((s) => (
                <Button key={s} variant="secondary" size="sm" onClick={() => void send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        }
      >
        {msgs.map((m) => (
          <ChatMessage key={m.id} role={m.role} name={m.role === "user" ? "你" : "夥伴"} density="compact">
            <p className={m.error ? "text-amber-200/80" : "whitespace-pre-wrap"}>{m.text || (busy ? "…" : "")}</p>
            {m.did.length > 0 && (
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {m.did.map((d, i) => (
                  <li key={i} className="flex items-center gap-1 rounded-full bg-[var(--nook-accent)]/15 px-2 py-0.5 text-xs text-[var(--nook-accent)]">
                    <Check className="size-3" />
                    {d}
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
        onSend={() => void send(draft)}
        onStop={() => abortRef.current?.abort()}
        loading={busy}
        placeholder="跟夥伴說…"
        maxRows={4}
        labels={{ send: "送出", stop: "停止" }}
        className="mt-2"
      />
    </div>
  );
}
