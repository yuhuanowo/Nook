"use client";

import { useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { Badge, Button, EmptyState, cn } from "@yuhuanowo/yunui";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { ChatComposer, ChatMessage, ChatMessageList } from "@yuhuanowo/yunui/chat";
import { STARTERS, abortCompanion, askCompanion, useChat } from "./chat";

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
        onStop={abortCompanion}
        loading={busy}
        placeholder="跟夥伴說…"
        maxRows={4}
        labels={{ send: "送出", stop: "停止" }}
        className="mt-2"
      />
    </div>
  );
}
