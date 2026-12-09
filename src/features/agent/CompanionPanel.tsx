"use client";

import { openLogin } from "@/features/account/LoginDialog";
import { useEffect, useState } from "react";
import { Check, ImagePlus, KeyRound, LogIn, Sparkles, X } from "lucide-react";
import { Badge, Button, EmptyState, IconButton, Skeleton, cn, toast } from "@yuhuanowo/yunui";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { ChatAttachment, ChatComposer, ChatMessage, ChatMessageList } from "@yuhuanowo/yunui/chat";
import { STARTERS, abortCompanion, askCompanion, readPicture, useChat, type CompanionStatus, type Pic } from "./chat";

// the last answer, so reopening the panel shows the right thing at once
let lastStatus: CompanionStatus | null = null;

function useCompanionStatus() {
  const [s, set] = useState<CompanionStatus | null>(lastStatus);
  useEffect(() => {
    const got = (v: CompanionStatus) => set((lastStatus = v));
    const load = () =>
      fetch("/api/agent/status")
        .then((r) => r.json())
        .then(got)
        .catch(() => got({ enabled: false, needsLogin: false, limit: null, used: null }));
    load();
    window.addEventListener("nook:companion-turn", load);
    return () => window.removeEventListener("nook:companion-turn", load);
  }, []);
  return s;
}

export function CompanionPanel() {
  const status = useCompanionStatus();
  // first time: wait for the answer instead of showing the chat and then "sign in first"
  if (!status)
    return (
      <div aria-busy aria-label="載入讀書夥伴">
        <PanelHeader title="讀書夥伴" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  if (!status.enabled)
    return (
      <div>
        <PanelHeader title="讀書夥伴" />
        <EmptyState icon={<KeyRound className="size-5" />} title="夥伴還沒啟用" description="這個網站還沒設定 Claude 的 API 金鑰，所以夥伴現在不能說話。其他功能都照常。" />
      </div>
    );
  if (status?.needsLogin)
    return (
      <div>
        <PanelHeader title="讀書夥伴" />
        <EmptyState
          icon={<Sparkles className="size-5" />}
          title="登入後就能聊"
          description="讀書夥伴需要登入（每人每天有固定次數），登入後它也會記得你的考試和習慣。"
          action={
            <Button variant="primary" onClick={openLogin}>
              <LogIn className="size-4" />
              登入或註冊
            </Button>
          }
        />
      </div>
    );
  return <Chat status={status} />;
}

function Chat({ status }: { status: CompanionStatus | null }) {
  const { msgs, busy, set } = useChat();
  const [draft, setDraft] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
  const left = status?.limit != null && status.used != null ? Math.max(0, status.limit - status.used) : null;
  const send = (text: string) => {
    if (left === 0) return toast.info("今天的次數用完了", "明天再聊。");
    setDraft("");
    const p = pics;
    setPics([]);
    void askCompanion(text, p);
  };
  // the system file picker, without a raw input in the panel
  const pickImages = () => {
    const el = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", multiple: true });
    el.onchange = () => void add(el.files);
    el.click();
  };
  const add = async (files: FileList | null) => {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, 3 - pics.length);
    try {
      const read = await Promise.all(list.map(readPicture));
      setPics((p) => [...p, ...read].slice(0, 3));
    } catch {
      toast.error("讀不了這張圖");
    }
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
            <span className="text-xs text-muted-foreground">{left != null ? `今天還能問 ${left} 次` : "看得到你的任務和計時"}</span>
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
            {m.pics && m.pics.length > 0 && (
              <div className="mb-1.5 flex flex-wrap gap-1.5">
                {m.pics.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={src} alt="" className="h-20 rounded-lg object-cover" />
                ))}
              </div>
            )}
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
        allowSendEmpty={pics.length > 0}
        attachments={
          pics.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {pics.map((p, i) => (
                <ChatAttachment
                  key={i}
                  name={p.name}
                  meta="圖片"
                  // eslint-disable-next-line @next/next/no-img-element
                  preview={<img src={p.preview} alt="" className="size-full object-cover" />}
                  actions={<IconButton label={`拿掉 ${p.name}`} icon={<X />} onClick={() => setPics((x) => x.filter((_, j) => j !== i))} />}
                />
              ))}
            </div>
          ) : undefined
        }
        toolbar={
          <>
            <IconButton label="附上圖片（筆記、題目、課表）" icon={<ImagePlus />} onClick={pickImages} disabled={pics.length >= 3 || busy} />
          </>
        }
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
