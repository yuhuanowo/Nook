"use client";

import { createElement, useEffect, useState } from "react";
import { BookMarked, Download, GitBranch, Info, NotebookPen, RotateCcw, Undo2 } from "lucide-react";
import { Badge, Button, IconButton, toast } from "@yuhuanowo/yunui";
import { ChatMessage, StreamingText, type StreamingAction } from "@yuhuanowo/yunui/chat";
import { AgentLoading, AgentTimeline, ApprovalQuestion, ArtifactCard, ModelAvatar, getModelDeveloperId, type AgentTimelineEntry, type ApprovalQuestionAnswers } from "@yuhuanowo/yunui/ai";
import { MarkdownRenderer } from "@yuhuanowo/yunui/content";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import type { AgentModel, Step } from "@/lib/agent/protocol";
import { AGENT_LABEL_UI, describeStep, stepGlyph, stepIcon, stepVerb } from "./steps";
import { switchToNookKey } from "./byok";
import { Quiz } from "@/features/library/Quiz";
import { JobCard } from "@/features/library/Jobs";
import { useStudyDoc } from "@/features/library/doc-store";
import { exportUrl } from "@/features/library/items";
import { groupApprovals } from "./approvals";
import { answerAsk, askCompanion, branchFrom, decideApprovals, regenerate, setFeedback, undo, useChat, type ChatMsg } from "./chat";

/** One of the companion's turns: a single process row (thinking + what it did), the answer, its questions and approvals. */

export const md = (text: string) => <MarkdownRenderer content={text} className="nook-companion-md" />;

const TIMELINE_LABELS = {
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

function secs(ms?: number) {
  return Math.max(1, Math.round((ms ?? 0) / 1000));
}

export function AssistantTurn({ m, last, models, signedIn, fastLabel }: { m: ChatMsg; last: boolean; models: AgentModel[]; signedIn: boolean; fastLabel?: string }) {
  const busy = useChat((s) => s.busy);
  const live = !!m.live;
  const steps = m.data.steps ?? [];
  const acts = steps.filter((s) => !s.parent);
  const model = models.find((x) => x.id === m.data.model);
  // 記憶整理 runs on the fast model; the others on the conversation's model
  const subagentModel = (s: Step) => ((s.input as { subagent_type?: string })?.subagent_type === "curator" ? (fastLabel ?? "快速模型") : (model?.label ?? m.data.model ?? ""));
  const [openTl, setOpenTl] = useState(false);
  const approvalGroups = groupApprovals(m.data.approvals ?? []);
  const pendingOk = live && approvalGroups.some((g) => g.kind === "pending");
  const thinkingLive = live && !!m.data.thinking && !m.text && !acts.some((s) => s.status !== "running");
  const runningStep = acts.findLast((s) => s.status === "running");

  // one row: "想了 3 秒 · 做了 2 件事", opening to the reasoning and every step (subagents with theirs nested)
  const blocks: AgentTimelineEntry[] = (() => {
    const out: AgentTimelineEntry[] = [];
    // only real reasoning gets a row; before anything arrives the reply shows AgentLoading (with the gateway's state when it's slow)
    if (m.data.thinking) out.push({ kind: "reasoning", id: "thinking", label: "思考過程", content: m.data.thinking, active: thinkingLive });
    for (const s of acts) {
      out.push(stepBlock(m.id, s, s.kind === "subagent" ? subagentModel(s) : undefined));
      for (const c of steps.filter((x) => x.parent === s.id)) out.push({ ...(stepBlock(m.id, c) as Extract<AgentTimelineEntry, { kind: "tool" }>), indent: true });
    }
    // a student's OK sits in the same timeline, after the steps; parallel requests of one tool are one block
    for (const g of approvalGroups) {
      if (g.kind === "done")
        out.push({
          kind: "approval",
          id: g.a.id,
          title: g.a.title,
          verb: g.a.tool,
          message: g.a.detail,
          allowLabel: "這次可以",
          denyLabel: "不要",
          decision: g.a.decision === "deny" ? "rejected" : "approved",
          decidedLabel: g.a.decision === "deny" ? "你沒有同意" : g.a.decision === "always" ? "這個對話都可以" : "你同意了",
        });
      else
        out.push({
          kind: "approval",
          id: g.list[0].id,
          title: `可以${g.title}嗎？`,
          verb: g.tool,
          ...(g.list.length > 1 ? { message: `共 ${g.list.length} 次，一次回答全部`, argsText: g.list.map((x) => x.detail ?? x.title).join("\n") } : { message: g.list[0].detail }),
          allowLabel: "這次可以",
          denyLabel: "不要",
          ...(g.canAlways ? { alwaysLabel: "這個對話都可以" } : {}),
          ...(live ? {} : { disabled: true, message: "沒有回答" }),
        });
    }
    return out;
  })();
  const decide = (id: string, d: "once" | "always" | "deny") => {
    const g = approvalGroups.find((x) => x.kind === "pending" && x.list[0].id === id);
    if (g?.kind === "pending") void decideApprovals(m.id, g.list, d);
  };

  // the gateway gone quiet (slow, or timing out and being retried): say that, not "thinking"
  const stalled = useStalled(live ? (m.lastEventAt ?? m.startedAt) : undefined, !!runningStep);
  const slow = m.retry ? `閘道沒有回應${m.retryStatus ? `（${m.retryStatus}）` : ""}，正在重試第 ${m.retry} 次…` : stalled ? "閘道回應很慢，還在等…" : null;

  const summary = live
    ? slow
      ? slow
      : runningStep
        ? `正在${stepVerb(runningStep)}…`
        : m.data.thinking && !m.text
          ? "思考中…"
          : "正在想…"
    : [m.data.thinking ? `想了 ${secs(m.data.thinkingMs)} 秒` : null, acts.length ? `做了 ${acts.length} 件事` : null].filter(Boolean).join(" · ") || "過程";

  const stats = m.data.stats;
  const details = [
    model?.label ?? m.data.model,
    stats ? `${stats.outputTokens} tokens` : null,
    stats ? `${(stats.latencyMs / 1000).toFixed(1)} 秒` : null,
    stats?.firstTokenMs ? `首字 ${(stats.firstTokenMs / 1000).toFixed(1)} 秒` : null,
    m.data.costUsd ? `US$${m.data.costUsd.toFixed(4)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const waiting = live && !m.text && !blocks.length;
  const showAnswer = !!m.text || m.data.state === "error" || m.data.state === "cancelled" || (!live && !acts.length && !m.data.ask);
  const onAction = (a: StreamingAction) => {
    if (a === "copy")
      void navigator.clipboard.writeText(m.text).then(
        () => toast.success("複製好了"),
        () => toast.error("沒辦法複製"),
      );
    if (a === "retry") void regenerate(m.id);
    if (a === "positive" || a === "negative") {
      setFeedback(m.id, a);
      toast.success(a === "positive" ? "收到，謝謝" : "收到，它會再改進");
    }
  };

  return (
    <ChatMessage
      role="assistant"
      density="compact"
      // who answered: the model's own mark in YunUI's rounded tile, and its name
      avatar={<ModelAvatar developer={getModelDeveloperId(m.data.model, model?.label)} provider={getModelDeveloperId(m.data.model, model?.label)} size={28} />}
      name={model?.label ?? (m.data.model ? m.data.model : "夥伴")}
    >
      {waiting && <AgentLoading label={slow ?? m.notice ?? "正在想"} startedAt={m.startedAt} formatElapsed={(s) => `${s.toFixed(1)} 秒`} />}
      {blocks.length > 0 && (
        <AgentTimeline
          blocks={blocks}
          active={live && !m.text}
          open={openTl || pendingOk}
          onOpenChange={setOpenTl}
          onApprove={(id) => decide(id, "once")}
          onApproveAlways={(id) => decide(id, "always")}
          onReject={(id) => decide(id, "deny")}
          labels={{ ...TIMELINE_LABELS, summary: () => summary }}
          renderContent={md}
          className="-ml-1.5 mb-1"
        />
      )}
      {m.data.todos && m.data.todos.length > 0 && <Checklist todos={m.data.todos} />}
      {showAnswer && (
        <StreamingText
          content={m.text ? [{ id: "answer", text: m.text }] : []}
          state={live ? "streaming" : m.data.state === "error" ? "error" : m.data.state === "cancelled" ? "cancelled" : m.text ? "complete" : "empty"}
          renderContent={md}
          sources={(m.data.sources ?? []).map((s) => ({ id: s.id, name: s.name, domain: s.domain, href: s.href }))}
          followUps={last && !busy ? (m.data.suggestions ?? []) : []}
          onFollowUp={(text) => void askCompanion(text)}
          onAction={busy ? undefined : onAction}
          revealActions={last ? "always" : "hover"}
          extraActions={
            !live ? (
              <>
                {details && <IconButton label={details} icon={<Info className="size-[15px]" />} className="p-1.5 text-muted-foreground" />}
                {signedIn && m.data.sdkUuid && !busy && (
                  <IconButton label="從這裡分岔一個新對話" icon={<GitBranch className="size-[15px]" />} className="p-1.5 text-muted-foreground" onClick={() => void branchFrom(m.id)} />
                )}
              </>
            ) : undefined
          }
          labels={{
            sources: "個來源",
            followUps: "接著問",
            actions: "這則回答",
            copyAnswer: "複製",
            retryAnswer: "重新回答",
            positiveFeedback: m.data.feedback === "positive" ? "覺得有幫助（已選）" : "有幫助",
            negativeFeedback: m.data.feedback === "negative" ? "沒幫助（已選）" : "沒幫助",
            streaming: "夥伴正在回答",
            error: m.data.error ?? "這則沒有回完。",
            cancelled: "你停下了這則回答。",
            empty: "夥伴這次沒有說話。",
          }}
        />
      )}
      {(m.data.state === "error" || m.data.state === "cancelled") && last && !busy && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void regenerate(m.id)}>
            <RotateCcw className="size-3.5" />
            再試一次
          </Button>
          {m.data.errorCode === "own_key" && (
            <Button variant="ghost" size="sm" onClick={() => void switchToNookKey().then(() => regenerate(m.id))}>
              改用 Nook 提供的
            </Button>
          )}
        </div>
      )}
      {(m.data.jobs ?? []).map((j) => (
        <JobCard key={j.id} id={j.id} title={j.title} kind={j.kind} />
      ))}
      {(m.data.artifacts ?? []).map((a) =>
        a.kind === "quiz" ? (
          <Quiz key={a.id} id={a.id} className="mt-3" />
        ) : (
          <ArtifactCard
            key={a.id}
            className="mt-3"
            icon={a.kind === "pack" ? <BookMarked /> : <NotebookPen />}
            title={a.title}
            meta={`${a.kind === "pack" ? "複習包" : "筆記"}${a.subject ? ` · ${a.subject}` : ""} · 存在資料夾`}
            onOpen={() => useStudyDoc.getState().open(a.id)}
            openLabel={`打開「${a.title}」`}
            actions={<IconButton label="匯出成 Markdown" icon={<Download className="size-4" />} className="p-1.5" onClick={() => window.open(exportUrl(a.id), "_blank")} />}
          />
        ),
      )}
      {m.data.ask && <AskCard m={m} live={live} />}
    </ChatMessage>
  );
}

function stepBlock(msgId: string, s: Step, modelName?: string): Extract<AgentTimelineEntry, { kind: "tool" }> {
  const d = describeStep(s);
  // a helper's row says who it is and which model did the work: "家教 · Qwen4 35B A3B · 講解導數"
  if (modelName) d.summary = [modelName, (s.input as { description?: string })?.description].filter(Boolean).join(" · ");
  const canUndo = !!s.undo && s.status === "done";
  return {
    kind: "tool",
    id: s.id,
    verb: s.kind === "subagent" ? (AGENT_LABEL_UI[(s.input as { subagent_type?: string })?.subagent_type ?? ""] ?? "助手") : stepVerb(s),
    summary: s.undone ? `${d.summary ?? ""}（已復原）` : d.summary,
    icon: stepIcon(s),
    iconNode: <StepTile step={s} />,
    status: s.status === "cancelled" ? "cancelled" : s.status,
    details: d.details.map((text, i) => ({ id: `${s.id}-${i}`, text })),
    action: canUndo ? (
      s.undone ? (
        <Badge variant="outline" className="text-[11px]">
          已復原
        </Badge>
      ) : (
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => void undo(msgId, s)}>
          <Undo2 className="size-3.5" />
          復原
        </Button>
      )
    ) : undefined,
  };
}

/** The companion's live checklist (its task list tools). */
function Checklist({ todos }: { todos: NonNullable<ChatMsg["data"]["todos"]> }) {
  const done = todos.filter((t) => t.status === "completed").length;
  return (
    <AgentTimeline
      className="-ml-1.5 mb-1"
      defaultOpen
      labels={{ ...TIMELINE_LABELS, summary: () => `清單 ${done}/${todos.length}` }}
      blocks={todos.map((t, i) => ({
        kind: "task" as const,
        id: `todo-${t.id}`,
        label: t.status === "in_progress" && t.activeForm ? t.activeForm : t.subject,
        status: t.status === "completed" ? ("done" as const) : t.status === "in_progress" ? ("running" as const) : ("pending" as const),
        step: i + 1,
      }))}
    />
  );
}

/** The SDK asks models to tag the suggested option "(Recommended)": shown in Chinese (the label sent back stays as the model wrote it). */
const shown = (label: string) => label.replace(/\s*[(（]\s*recommended\s*[)）]/gi, "（建議）");

/** The SDK's AskUserQuestion: one or more questions with choices (and "其他"). */
function AskCard({ m, live }: { m: ChatMsg; live: boolean }) {
  const ask = m.data.ask!;
  const [answers, setAnswers] = useState<ApprovalQuestionAnswers>({});
  const [active, setActive] = useState(ask.questions[0]?.question ?? "");
  if (ask.answers)
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        你回答了：
        {Object.values(ask.answers).map(shown).join("；")}
      </p>
    );
  if (ask.dismissed || !live) return <p className="mt-2 text-xs text-muted-foreground">（沒回答：{ask.questions.map((q) => q.question).join("；")}）</p>;
  const submit = (v: ApprovalQuestionAnswers) => {
    const out: Record<string, string> = {};
    for (const q of ask.questions) {
      const a = v[q.question];
      const picked = (a?.optionIds ?? []).filter((id) => id !== "__other");
      const other = a?.otherText?.trim();
      const text = [...picked, ...(other ? [other] : [])].join("、");
      if (text) out[q.question] = text;
    }
    void answerAsk(m.id, out);
  };
  return (
    <ApprovalQuestion
      className="mt-2"
      questions={ask.questions.map((q) => ({
        id: q.question,
        title: q.question,
        message: q.header ? <span className="text-xs text-muted-foreground">{q.header}</span> : undefined,
        type: q.multiSelect ? "multiple" : "single",
        options: q.options.map((o) => ({ id: o.label, label: shown(o.label), detail: o.description })),
        other: { id: "__other", label: "其他", placeholder: "自己說…" },
        required: true,
      }))}
      activeQuestionId={active}
      onActiveQuestionChange={setActive}
      answers={answers}
      onAnswersChange={setAnswers}
      onSubmit={submit}
      onDismiss={() => void answerAsk(m.id, null)}
      labels={{ dismiss: "先不回答", back: "上一題", next: "下一題", skip: "跳過", submit: "回答", submitting: "送出中", otherPlaceholder: "自己說…", progress: (c, t) => `${c} / ${t}` }}
    />
  );
}

/** The tool's own icon in YunUI's rounded-square tile. */
function StepTile({ step }: { step: Step }) {
  return <IconTile size={20}>{createElement(stepGlyph(step))}</IconTile>;
}

/**
 * True once a live reply has had no event for 25 s (no token, no step) — a tool can legitimately
 * take that long, so a running step doesn't count. Re-checked every few seconds.
 */
function useStalled(lastEventAt: number | undefined, busyStep: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (lastEventAt === undefined) return;
    const t = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(t);
  }, [lastEventAt]);
  return lastEventAt !== undefined && !busyStep && now - lastEventAt > 25_000;
}
