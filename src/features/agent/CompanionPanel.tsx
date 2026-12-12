"use client";

import "@yuhuanowo/yunui/content.css";
import "katex/dist/katex.min.css";
import { openLogin } from "@/features/account/LoginDialog";
import { useEffect, useMemo, useState } from "react";
import { Brain, ImagePlus, KeyRound, LogIn, MessageSquarePlus, RotateCcw, Sparkles, X } from "lucide-react";
import { Badge, Button, EmptyState, IconButton, Skeleton, toast } from "@yuhuanowo/yunui";
import { ChatAttachment, ChatComposer, ChatMessage, ChatMessageList, GenerationStats, StreamingText, type StreamingAction } from "@yuhuanowo/yunui/chat";
import { AgentLoading, AgentTimeline, ApprovalQuestion, ThinkingBlock, type AgentTimelineEntry, type ApprovalQuestionAnswers } from "@yuhuanowo/yunui/ai";
import { MarkdownRenderer } from "@yuhuanowo/yunui/content";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import type { AgentModel } from "@/lib/agent/protocol";
import {
  COMMANDS,
  SOURCES,
  STARTERS,
  abortCompanion,
  answerAsk,
  askCompanion,
  newConversation,
  readPicture,
  regenerate,
  useChat,
  type CompanionStatus,
  type Msg,
  type Pic,
  type SourceId,
  type ToolStep,
} from "./chat";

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
  if (status.needsLogin)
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

/* ───────── tool steps ───────── */

const VERB: Record<string, { verb: string; icon: "write" | "run" | "tool" | "read" | "think" }> = {
  add_tasks: { verb: "新增任務", icon: "write" },
  complete_task: { verb: "勾掉任務", icon: "write" },
  start_focus: { verb: "開始專注", icon: "run" },
  set_soundscape: { verb: "換音景", icon: "tool" },
  set_scene: { verb: "換場景", icon: "tool" },
  remember: { verb: "記住", icon: "think" },
  forget: { verb: "忘掉", icon: "think" },
};
const SOUND_NAME: Record<string, string> = {
  rain: "雨",
  thunder: "雷",
  fire: "火",
  waves: "海浪",
  wind: "風",
  stream: "溪流",
  birds: "鳥",
  crickets: "蟲鳴",
  cafe: "咖啡廳",
  keyboard: "鍵盤",
  pages: "翻書",
  white: "白噪音",
  pink: "粉紅噪音",
  brown: "棕噪音",
};

type In = Record<string, unknown>;
function describe(step: ToolStep): { summary?: string; details: string[] } {
  const a = (step.input ?? {}) as In;
  switch (step.name) {
    case "add_tasks": {
      const tasks = Array.isArray(a.tasks) ? (a.tasks as { title?: string; estimate?: number }[]) : [];
      return { summary: tasks.length ? `${tasks.length} 項` : undefined, details: tasks.map((t) => `${t.title ?? ""}${t.estimate ? ` · ${t.estimate} 個番茄` : ""}`) };
    }
    case "complete_task":
      return { summary: typeof a.title === "string" ? `「${a.title}」` : undefined, details: [] };
    case "start_focus":
      return { summary: typeof a.minutes === "number" ? `${a.minutes} 分鐘` : undefined, details: [] };
    case "set_soundscape": {
      const mix = (a.sounds ?? {}) as Record<string, number>;
      const on = Object.entries(mix).filter(([, v]) => v > 0);
      return { summary: on.map(([k]) => SOUND_NAME[k] ?? k).join("、") || undefined, details: on.map(([k, v]) => `${SOUND_NAME[k] ?? k} ${Math.round(v * 100)}%`) };
    }
    case "set_scene":
      return { summary: typeof a.sceneId === "string" ? a.sceneId : undefined, details: [] };
    case "remember":
      return { summary: typeof a.key === "string" ? a.key : undefined, details: typeof a.value === "string" ? [a.value] : [] };
    case "forget":
      return { summary: typeof a.key === "string" ? a.key : undefined, details: [] };
    default:
      return { details: [] };
  }
}

function timeline(tools: ToolStep[]): AgentTimelineEntry[] {
  return tools
    .filter((t) => t.name !== "ask_choice")
    .map((t) => {
      const v = VERB[t.name] ?? { verb: t.name || "動作", icon: "tool" as const };
      const d = describe(t);
      const summary = t.note && t.name !== "add_tasks" && t.name !== "set_soundscape" ? t.note : d.summary;
      return {
        kind: "tool" as const,
        id: t.id,
        verb: v.verb,
        summary,
        icon: v.icon,
        status: t.status,
        details: d.details.map((text, i) => ({ id: `${t.id}-${i}`, text })),
      };
    });
}

const TIMELINE_LABELS = {
  summary: (c: { tools: number }) => `用了 ${c.tools} 個動作`,
  stepCount: (n: number) => `${n} 步`,
  process: "過程",
  completed: "完成",
  failed: "失敗",
  cancelled: "取消",
  pending: "等待中",
  running: "進行中",
  error: "失敗",
  waitingForHost: "等你決定",
  toolOutput: (verb: string) => `${verb} 的結果`,
  showDiff: (file: string) => `看 ${file} 的變動`,
};

const md = (text: string) => <MarkdownRenderer content={text} className="nook-companion-md" />;

/* ───────── messages ───────── */

function Answer({ m, last, busy, models, moved }: { m: Msg; last: boolean; busy: boolean; models: AgentModel[]; moved: boolean }) {
  const model = models.find((x) => x.id === m.model);
  const live = m.state === "waiting" || m.state === "streaming";
  const thinkingLive = live && !!m.thinking && m.thinkingMs == null;
  const steps = useMemo(() => timeline(m.tools ?? []), [m.tools]);
  const waiting = live && !m.text && !m.thinking && steps.length === 0 && !m.ask;
  const showAnswer = !!m.text || m.state === "error" || m.state === "cancelled" || (m.state === "complete" && steps.length === 0 && !m.ask);
  const onAction = (a: StreamingAction) => {
    if (a === "copy")
      void navigator.clipboard.writeText(m.text).then(
        () => toast.success("複製好了"),
        () => toast.error("沒辦法複製"),
      );
    if (a === "retry") void regenerate(m.id);
    if (a === "positive" || a === "negative") {
      useChat.getState().set({ msgs: useChat.getState().msgs.map((x) => (x.id === m.id ? { ...x, feedback: a } : x)) });
      toast.success(a === "positive" ? "收到，謝謝" : "收到，它會再改進");
    }
  };

  return (
    <ChatMessage
      role="assistant"
      name="夥伴"
      density="compact"
      badges={model ? <Badge variant="outline">{model.label}</Badge> : undefined}
      footer={
        m.state === "complete" && m.stats && m.stats.outputTokens > 0 ? (
          <GenerationStats
            tokens={m.stats.outputTokens}
            latencyMs={m.stats.latencyMs}
            labels={{ tokens: "tokens", speed: "tok/s" }}
            formatLatency={(ms) => `${(ms / 1000).toFixed(1)} 秒`}
            className="mt-1"
          />
        ) : undefined
      }
    >
      {waiting && <AgentLoading label={m.retry ? `連線不穩，重試第 ${m.retry} 次` : "正在想"} startedAt={m.startedAt} formatElapsed={(s) => `${s.toFixed(1)} 秒`} />}
      {m.thinking && (
        <ThinkingBlock
          content={m.thinking}
          isStreaming={thinkingLive}
          defaultOpen={false}
          labels={{
            title: thinkingLive ? "思考中" : m.thinkingMs != null ? `想了 ${Math.max(1, Math.round(m.thinkingMs / 1000))} 秒` : "思考過程",
            active: "思考中",
            inProgress: "思考中",
            completed: m.thinkingMs != null ? `想了 ${Math.max(1, Math.round(m.thinkingMs / 1000))} 秒` : "想好了",
            failed: "中斷",
            cancelled: "停了",
            pending: "等待中",
          }}
          renderContent={md}
        />
      )}
      {steps.length > 0 && <AgentTimeline blocks={steps} labels={TIMELINE_LABELS} defaultOpen={steps.length <= 3} className="my-1.5" />}
      {showAnswer && (
        <StreamingText
          content={m.text ? [{ id: "answer", text: m.text }] : []}
          state={m.state === "streaming" || m.state === "waiting" ? "streaming" : m.state === "error" ? "error" : m.state === "cancelled" ? "cancelled" : m.text ? "complete" : "empty"}
          renderContent={md}
          onAction={busy ? undefined : onAction}
          labels={{
            actions: "這則回答",
            copyAnswer: "複製",
            retryAnswer: "重新回答",
            positiveFeedback: m.feedback === "positive" ? "覺得有幫助（已選）" : "有幫助",
            negativeFeedback: m.feedback === "negative" ? "沒幫助（已選）" : "沒幫助",
            streaming: "夥伴正在回答",
            error: m.error ?? "這則沒有回完。",
            cancelled: "你停下了這則回答。",
            empty: "夥伴這次沒有說話。",
          }}
        />
      )}
      {(m.state === "error" || m.state === "cancelled") && last && !busy && (
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => void regenerate(m.id)}>
          <RotateCcw className="size-3.5" />
          再試一次
        </Button>
      )}
      {m.ask && (moved && m.ask.answer === undefined ? <p className="mt-2 text-xs text-muted-foreground">（沒回答這題：{m.ask.data.question}）</p> : <Ask m={m} disabled={busy} />)}
    </ChatMessage>
  );
}

function Ask({ m, disabled }: { m: Msg; disabled: boolean }) {
  const ask = m.ask!;
  const [answers, setAnswers] = useState<ApprovalQuestionAnswers>({});
  if (ask.answer !== undefined) return ask.answer ? <p className="mt-2 text-xs text-muted-foreground">你回答了：{ask.answer}</p> : null;
  const options = ask.data.options.map((label, i) => ({ id: `o${i}`, label }));
  const submit = (a: ApprovalQuestionAnswers) => {
    const got = a.q;
    const picked = (got?.optionIds ?? []).map((id) => options.find((o) => o.id === id)?.label).filter(Boolean) as string[];
    const other = got?.otherText?.trim();
    const answer = [...picked.filter((x) => x !== "其他"), ...(other ? [other] : [])].join("、");
    if (answer) void answerAsk(m.id, answer);
  };
  return (
    <ApprovalQuestion
      className="mt-2"
      questions={[{ id: "q", title: ask.data.question, type: ask.data.multiple ? "multiple" : "single", options, other: { id: "other", label: "其他", placeholder: "自己說…" }, required: true }]}
      activeQuestionId="q"
      answers={answers}
      onAnswersChange={setAnswers}
      onSubmit={submit}
      onDismiss={() => void answerAsk(m.id, "")}
      disabled={disabled}
      labels={{ dismiss: "先不回答", back: "上一題", next: "下一題", skip: "跳過", submit: "回答", submitting: "送出中", otherPlaceholder: "自己說…", progress: (c, t) => `${c} / ${t}` }}
    />
  );
}

/* ───────── chat ───────── */

function Chat({ status }: { status: CompanionStatus }) {
  const { msgs, busy, model: chosen, deep, shared, set } = useChat();
  const [draft, setDraft] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
  const models = useMemo(() => status.models ?? [], [status.models]);
  const current = models.find((x) => x.id === chosen) ?? models.find((x) => x.id === status.model) ?? models[0];
  const left = status.limit != null && status.used != null ? Math.max(0, status.limit - status.used) : null;
  const canSee = current?.images ?? true;
  const lastAssistant = msgs.findLast((m) => m.role === "assistant")?.id;
  // a question the student talked past is closed
  const lastUserAt = msgs.findLastIndex((m) => m.role === "user");

  const send = (text: string) => {
    if (left === 0) return toast.info("今天的次數用完了", "明天再聊。");
    if (busy || (!text.trim() && !pics.length)) return;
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

  // the panel's height cap minus its padding (globals.css .nook-panel), so the composer never scrolls out of view
  return (
    <div className="flex h-[min(620px,calc(100dvh-var(--edge)-160px))] flex-col max-sm:h-[calc(100dvh-190px-env(safe-area-inset-top,0px))]">
      <PanelHeader
        title="讀書夥伴"
        action={
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{left != null ? `今天還能問 ${left} 次` : "看得到你分享的東西"}</span>
            {msgs.length > 0 && <IconButton label="新對話" icon={<MessageSquarePlus />} onClick={newConversation} />}
          </div>
        }
      />
      <ChatMessageList
        className="min-h-0 flex-1"
        empty={
          <div className="flex flex-col gap-3 py-2">
            <EmptyState icon={<Sparkles className="size-5" />} title="今天想怎麼讀？" description="排計畫、拆任務、講解觀念、開始專注、換聲音，跟它說就好。打 / 有快速指令，@ 選要讓它看到什麼。" />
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
        {msgs.map((m, i) =>
          m.role === "user" ? (
            <ChatMessage key={m.id} role="user" name="你" density="compact">
              {m.pics && m.pics.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  {m.pics.map((src, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={src} alt="" className="h-20 rounded-lg object-cover" />
                  ))}
                </div>
              )}
              <p className="whitespace-pre-wrap">{m.text}</p>
            </ChatMessage>
          ) : (
            <Answer key={m.id} m={m} last={m.id === lastAssistant} busy={busy} models={models} moved={i < lastUserAt} />
          ),
        )}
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
                  meta={canSee ? "圖片" : "這個模型看不到圖"}
                  status={canSee ? undefined : "error"}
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
            <IconButton
              label={canSee ? "附上圖片（筆記、題目、課表）" : "這個模型看不到圖片"}
              icon={<ImagePlus className="size-4" />}
              className="p-1.5"
              onClick={pickImages}
              disabled={pics.length >= 3 || busy || !canSee}
            />
            {current?.thinking !== false && (
              <IconButton
                label={deep ? "深入想：開（會想比較久再回答）" : "深入想：關（打開後會想比較久再回答）"}
                icon={<Brain className="size-4" />}
                className="p-1.5"
                pressed={deep}
                onClick={() => set({ deep: !deep })}
              />
            )}
          </>
        }
        sourceItems={SOURCES.map((s) => ({ id: s.id, label: s.label, description: s.description }))}
        selectedSourceIds={shared}
        onSourceToggle={(id, on) => set({ shared: on ? [...new Set([...shared, id as SourceId])] : shared.filter((x) => x !== id) })}
        commandItems={COMMANDS}
        modelItems={
          models.length > 1
            ? models.map((x) => ({ id: x.id, label: x.label, description: [!x.thinking && "不顯示思考", !x.images && "看不到圖"].filter(Boolean).join(" · ") || undefined }))
            : undefined
        }
        selectedModelId={current?.id}
        onModelChange={(id) => set({ model: id })}
        onStop={abortCompanion}
        loading={busy}
        placeholder="跟夥伴說…（/ 指令、@ 分享）"
        maxRows={5}
        labels={{
          send: "送出",
          stop: "停止",
          prompt: "跟夥伴說",
          sources: "分享",
          commands: "指令",
          model: "選模型",
          noSources: "沒有可分享的",
          noCommands: "沒有指令",
          noModels: "沒有可用的模型",
          noMatchingSources: "找不到",
          noMatchingCommands: "找不到這個指令",
          removeSource: (label) => `不分享${label}`,
        }}
        className="mt-2"
      />
    </div>
  );
}
