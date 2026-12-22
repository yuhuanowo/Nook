"use client";

import { createElement, useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileImage, FileSpreadsheet, FileText, GitBranch, Presentation, Printer, RotateCcw, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge, Button, IconButton, toast } from "@yuhuanowo/yunui";
import { ChatMessage, GenerationStats, StreamingText, parseCitationHref, type StreamingAction } from "@yuhuanowo/yunui/chat";
import { AgentLoading, AgentRunStatus, AgentTimeline, ApprovalQuestion, ArtifactCard, type AgentRunState, type AgentTimelineEntry, type ApprovalQuestionAnswers } from "@yuhuanowo/yunui/ai";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/model";
import { InlineCitation, MarkdownRenderer } from "@yuhuanowo/yunui/content";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import type { AgentModel, Step } from "@/lib/agent/protocol";
import { agentLabel, describeStep, stepDoing, stepGlyph, stepIcon, stepVerb, timelineLabels, type StepT } from "./steps";
import { citeTokens } from "./citations";
import { switchToNookKey } from "./byok";
import { Quiz } from "@/features/library/Quiz";
import { JobCard } from "@/features/library/Jobs";
import { useStudyDoc } from "@/features/library/doc-store";
import { exportUrl, kindLine, type LibT } from "@/features/library/items";
import { approvalTitle, groupApprovals, lowerFirst } from "./approvals";
import { answerAsk, askCompanion, branchFrom, decideApprovals, regenerate, setFeedback, undo, useChat, type ChatMsg } from "./chat";

/** One of the companion's turns: a single process row (thinking + what it did), the answer, its questions and approvals. */

const md = (text: string) => <MarkdownRenderer blockRemoteImages content={text} className="nook-companion-md" />;

function secs(ms?: number) {
  return Math.max(1, Math.round((ms ?? 0) / 1000));
}

export function AssistantTurn({ m, last, models, signedIn, fastLabel }: { m: ChatMsg; last: boolean; models: AgentModel[]; signedIn: boolean; fastLabel?: string }) {
  const t = useTranslations("companion");
  const tl = useTranslations("library") as unknown as LibT;
  const ts = t as unknown as StepT;
  const busy = useChat((s) => s.busy);
  // went on without the page (closed, asleep): working on the server, the reply lands in the thread
  const running = useChat((s) => s.running);
  const background = m.data.state === "background" && running;
  const live = !!m.live || background;
  const steps = m.data.steps ?? [];
  const acts = steps.filter((s) => !s.parent);
  const model = models.find((x) => x.id === m.data.model);
  // 記憶整理 runs on the fast model; the others on the conversation's model
  const subagentModel = (s: Step) => ((s.input as { subagent_type?: string })?.subagent_type === "curator" ? (fastLabel ?? t("turn.fastModel")) : (model?.label ?? m.data.model ?? ""));
  const [openTl, setOpenTl] = useState(false);
  const approvalGroups = groupApprovals(m.data.approvals ?? []);
  const pendingOk = live && approvalGroups.some((g) => g.kind === "pending");
  const thinkingLive = live && !!m.data.thinking && !m.text && !acts.some((s) => s.status !== "running");
  const runningStep = acts.findLast((s) => s.status === "running");

  // one row: "想了 3 秒 · 做了 2 件事", opening to the reasoning and every step (subagents with theirs nested)
  const blocks: AgentTimelineEntry[] = (() => {
    const out: AgentTimelineEntry[] = [];
    // only real reasoning gets a row; before anything arrives the reply shows AgentLoading (with the gateway's state when it's slow)
    if (m.data.thinking) out.push({ kind: "reasoning", id: "thinking", label: t("turn.reasoning"), content: m.data.thinking, active: thinkingLive });
    for (const s of acts) {
      out.push(stepBlock(m.id, s, ts, s.kind === "subagent" ? subagentModel(s) : undefined));
      for (const c of steps.filter((x) => x.parent === s.id)) out.push({ ...(stepBlock(m.id, c, ts) as Extract<AgentTimelineEntry, { kind: "tool" }>), indent: true });
    }
    // a student's OK sits in the same timeline, after the steps; parallel requests of one tool are one block
    for (const g of approvalGroups) {
      if (g.kind === "done")
        out.push({
          kind: "approval",
          id: `ok-${g.a.id}`,
          title: approvalTitle(g.a.title, ts),
          message: g.a.detail,
          allowLabel: t("approval.allow"),
          denyLabel: t("approval.deny"),
          decision: g.a.decision === "deny" ? "rejected" : "approved",
          decidedLabel: g.a.decision === "deny" ? t("approval.rejected") : g.a.decision === "always" ? t("approval.allowedAlways") : t("approval.allowedOnce"),
        });
      else
        out.push({
          kind: "approval",
          id: `ok-${g.list[0].id}`,
          // the tool's own name is never shown; several at once read as plural and list what each is about
          title: t("approval.question", { title: lowerFirst(approvalTitle(g.title, ts, g.list.length > 1)) }),
          ...(g.list.length > 1 ? { message: t("approval.all"), argsText: g.list.map((x) => x.detail ?? x.title).join("\n") } : { message: g.list[0].detail }),
          allowLabel: t("approval.allow"),
          denyLabel: t("approval.deny"),
          ...(g.canAlways ? { alwaysLabel: t("approval.always") } : {}),
          ...(live ? {} : { disabled: true, message: t("approval.noAnswer") }),
        });
    }
    return out;
  })();
  const decide = (id: string, d: "once" | "always" | "deny") => {
    const g = approvalGroups.find((x) => x.kind === "pending" && `ok-${x.list[0].id}` === id);
    if (g?.kind === "pending") void decideApprovals(m.id, g.list, d);
  };

  // the gateway gone quiet (slow, or timing out and being retried): say that, not "thinking"
  const stalled = useStalled(live ? (m.lastEventAt ?? m.startedAt) : undefined, !!runningStep);
  const slow = m.retry ? (m.retryStatus ? t("turn.retryAttemptStatus", { status: m.retryStatus, attempt: m.retry }) : t("turn.retryAttempt", { attempt: m.retry })) : stalled ? t("turn.slow") : null;

  // the process row only says what is in it; what's happening right now is the run status above it
  const summary =
    [m.data.thinking && m.data.thinkingMs ? t("turn.thought", { secs: secs(m.data.thinkingMs) }) : null, acts.length ? t("turn.acted", { count: acts.length }) : null].filter(Boolean).join(" · ") ||
    t("timeline.process");
  const run: { label: string; phase: AgentRunState; active?: boolean } | null = !live
    ? null
    : background
      ? { label: t("turn.background"), phase: "acting", active: true }
      : slow
        ? { label: slow, phase: "waiting", active: true }
        : pendingOk
          ? { label: t("timeline.waitingForHost"), phase: "waiting", active: false }
          : runningStep
            ? { label: stepDoing(runningStep, ts), phase: "acting" }
            : !m.text
              ? { label: m.data.thinking ? t("turn.thinking") : (m.notice ?? t("turn.thinkingNow")), phase: "thinking" }
              : null;

  const stats = m.data.stats;
  const answerMd = useAnswerMarkdown(m.data.sources);
  const sources = useMemo(() => (m.data.sources ?? []).map((s) => ({ id: s.id, name: s.name, domain: s.domain, href: s.href })), [m.data.sources]);
  const content = useMemo(() => citeTokens(m.text, sources), [m.text, sources]);

  // before anything has happened (and the gateway isn't slow) the loader with its clock; after that the run status
  const loading = live && !m.text && !blocks.length && !slow && !background;
  const showAnswer = !!m.text || m.data.state === "error" || m.data.state === "cancelled" || (!live && !acts.length && !m.data.ask);
  const onAction = (a: StreamingAction) => {
    if (a === "copy")
      void navigator.clipboard.writeText(m.text).then(
        () => toast.success(t("turn.copied")),
        () => toast.error(t("turn.copyFailed")),
      );
    if (a === "retry") void regenerate(m.id);
    if (a === "positive" || a === "negative") {
      setFeedback(m.id, a);
      toast.success(a === "positive" ? t("turn.feedbackPositive") : t("turn.feedbackNegative"));
    }
  };

  return (
    <ChatMessage
      role="assistant"
      density="compact"
      // who answered: the model's own mark in YunUI's rounded tile, and its name
      avatar={<ModelAvatar developer={getModelDeveloperId(m.data.model, model?.label)} provider={getModelDeveloperId(m.data.model, model?.label)} size={28} />}
      name={model?.label ?? (m.data.model ? m.data.model : t("turn.fallbackName"))}
    >
      {loading ? (
        <AgentLoading label={m.notice ?? t("turn.working")} startedAt={m.startedAt} formatElapsed={(s) => t("turn.seconds", { secs: s.toFixed(1) })} />
      ) : (
        run && <AgentRunStatus label={run.label} phase={run.phase} active={run.active} className="-ml-0.5" />
      )}
      {blocks.length > 0 && (
        <AgentTimeline
          blocks={blocks}
          open={openTl || pendingOk}
          onOpenChange={setOpenTl}
          onApprove={(id) => decide(id, "once")}
          onApproveAlways={(id) => decide(id, "always")}
          onReject={(id) => decide(id, "deny")}
          labels={{ ...timelineLabels(ts), summary: () => summary }}
          renderContent={md}
          className="-ml-1.5 mb-1"
        />
      )}
      {m.data.todos && m.data.todos.length > 0 && <Checklist todos={m.data.todos} />}
      {showAnswer && (
        <StreamingText
          content={content}
          state={live ? "streaming" : m.data.state === "error" ? "error" : m.data.state === "cancelled" ? "cancelled" : m.text ? "complete" : "empty"}
          renderContent={answerMd}
          sources={sources}
          followUps={last && !busy ? (m.data.suggestions ?? []) : []}
          onFollowUp={(text) => void askCompanion(text)}
          onAction={busy ? undefined : onAction}
          revealActions={last ? "always" : "hover"}
          extraActions={
            !live ? (
              <>
                <GenerationStats
                  compact
                  model={model?.label ?? m.data.model}
                  inputTokens={stats?.inputTokens}
                  outputTokens={stats?.outputTokens}
                  tokensPerSecond={null}
                  latencyMs={stats?.latencyMs}
                  firstTokenMs={stats?.firstTokenMs ?? undefined}
                  costUsd={m.data.costUsd || undefined}
                  formatLatency={(ms) => t("turn.seconds", { secs: (ms / 1000).toFixed(1) })}
                  formatCost={(usd) => `US$${usd.toFixed(4)}`}
                  labels={{
                    details: t("turn.stats.details"),
                    model: t("turn.stats.model"),
                    inputTokens: t("turn.stats.input"),
                    outputTokens: t("turn.stats.output"),
                    tokens: t("turn.stats.tokens"),
                    latency: t("turn.stats.latency"),
                    firstToken: t("turn.stats.firstToken"),
                    cost: t("turn.stats.cost"),
                  }}
                />
                {signedIn && m.data.sdkUuid && !busy && (
                  <IconButton label={t("turn.branch")} icon={<GitBranch className="size-[15px]" />} className="p-1.5 text-muted-foreground" onClick={() => void branchFrom(m.id)} />
                )}
              </>
            ) : undefined
          }
          errorActions={
            (m.data.state === "error" || m.data.state === "cancelled") && last && !busy ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => void regenerate(m.id)}>
                  <RotateCcw className="size-3.5" />
                  {t("turn.retry")}
                </Button>
                {m.data.errorCode === "own_key" && (
                  <Button variant="ghost" size="sm" onClick={() => void switchToNookKey().then(() => regenerate(m.id))}>
                    {t("turn.useNookKey")}
                  </Button>
                )}
              </>
            ) : undefined
          }
          labels={{
            sources: sources.length === 1 ? t("turn.sourceOne") : t("turn.sourceMany"),
            followUps: t("turn.followUps"),
            actions: t("turn.actions"),
            copyAnswer: t("turn.copyAnswer"),
            retryAnswer: t("turn.retryAnswer"),
            positiveFeedback: m.data.feedback === "positive" ? t("turn.helpfulPicked") : t("turn.helpful"),
            negativeFeedback: m.data.feedback === "negative" ? t("turn.notHelpfulPicked") : t("turn.notHelpful"),
            streaming: t("turn.streaming"),
            error: m.data.error ?? t("turn.errorDefault"),
            cancelled: t("turn.cancelled"),
            empty: t("turn.empty"),
          }}
        />
      )}
      {(m.data.jobs ?? []).map((j) => (
        <JobCard key={j.id} id={j.id} title={j.title} kind={j.kind} />
      ))}
      {(m.data.artifacts ?? []).map((a) =>
        a.kind === "quiz" ? (
          <Quiz key={a.id} id={a.id} className="mt-3" />
        ) : a.kind === "file" ? (
          <WorkspaceFileCard key={a.id} path={a.path ?? a.title} className="mt-3" />
        ) : (
          <ArtifactCard
            key={a.id}
            className="mt-3"
            kind={a.kind}
            title={a.title}
            meta={`${kindLine(a.kind, tl)}${a.subject ? ` · ${a.subject}` : ""} · ${t("turn.savedInFolder")}`}
            onOpen={() => useStudyDoc.getState().open(a.id)}
            openLabel={t("turn.open", { title: a.title })}
            actions={
              <>
                {/* a handout to print or keep: the paper page opens the print dialog (Save as PDF) */}
                <IconButton label={t("turn.exportPdf")} icon={<Printer className="size-4" />} className="p-1.5" onClick={() => window.open(`/study/print/${a.id}`, "_blank")} />
                <IconButton label={t("turn.export")} icon={<Download className="size-4" />} className="p-1.5" onClick={() => window.open(exportUrl(a.id), "_blank")} />
              </>
            }
          />
        ),
      )}
      {m.data.ask && <AskCard m={m} live={live} />}
    </ChatMessage>
  );
}

/** The answer's Markdown, where a citation token (a fragment link StreamingText writes) becomes YunUI's InlineCitation chip. */
function useAnswerMarkdown(sources: ChatMsg["data"]["sources"]) {
  const byId = useMemo(() => new Map((sources ?? []).map((s) => [s.id, s])), [sources]);
  const renderLink = useCallback(
    ({ href }: { href?: string }) => {
      const id = parseCitationHref(href);
      const src = id ? byId.get(id) : undefined;
      if (!src) return undefined;
      return <InlineCitation label={src.domain || src.name} title={src.name} meta={src.domain} onOpen={() => window.open(src.href, "_blank", "noopener,noreferrer")} />;
    },
    [byId],
  );
  return useCallback((text: string) => <MarkdownRenderer blockRemoteImages content={text} className="nook-companion-md" renderLink={renderLink} />, [renderLink]);
}

function stepBlock(msgId: string, s: Step, t: StepT, modelName?: string): Extract<AgentTimelineEntry, { kind: "tool" }> {
  const d = describeStep(s, t);
  // a helper's row says who it is and which model did the work: "家教 · Qwen4 35B A3B · 講解導數"
  if (modelName) d.summary = [modelName, (s.input as { description?: string })?.description].filter(Boolean).join(" · ");
  const canUndo = !!s.undo && s.status === "done";
  return {
    kind: "tool",
    id: s.id,
    verb: s.kind === "subagent" ? agentLabel((s.input as { subagent_type?: string })?.subagent_type, t) : stepVerb(s, t),
    summary: s.undone ? t("turn.undoneSummary", { summary: d.summary ?? "" }).trim() : d.summary,
    icon: stepIcon(s),
    iconNode: <StepTile step={s} />,
    status: s.status === "cancelled" ? "cancelled" : s.status,
    details: d.details.map((text, i) => ({ id: `${s.id}-${i}`, text })),
    action: canUndo ? (
      s.undone ? (
        <Badge variant="outline" className="text-[11px]">
          {t("turn.undone")}
        </Badge>
      ) : (
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => void undo(msgId, s)}>
          <Undo2 className="size-3.5" />
          {t("turn.undo")}
        </Button>
      )
    ) : undefined,
  };
}

/** The companion's live checklist (its task list tools). */
function Checklist({ todos }: { todos: NonNullable<ChatMsg["data"]["todos"]> }) {
  const t = useTranslations("companion");
  const done = todos.filter((x) => x.status === "completed").length;
  return (
    <AgentTimeline
      className="-ml-1.5 mb-1"
      defaultOpen
      labels={{ ...timelineLabels(t as unknown as StepT), summary: () => t("turn.checklist", { done, total: todos.length }) }}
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

/** The SDK asks models to tag the suggested option "(Recommended)": shown in the student's language (the label sent back stays as the model wrote it). */
const shown = (label: string, rec: string) => label.replace(/\s*[(（]\s*recommended\s*[)）]/gi, rec);

/** The SDK's AskUserQuestion: one or more questions with choices (and "其他"). */
function AskCard({ m, live }: { m: ChatMsg; live: boolean }) {
  const t = useTranslations("companion");
  const sep = t("ask.sep");
  const rec = t("ask.recommended");
  const ask = m.data.ask!;
  const [answers, setAnswers] = useState<ApprovalQuestionAnswers>({});
  const [active, setActive] = useState(ask.questions[0]?.question ?? "");
  if (ask.answers)
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        {t("ask.answered", {
          answers: Object.values(ask.answers)
            .map((a) => shown(a, rec))
            .join(sep),
        })}
      </p>
    );
  if (ask.dismissed || !live) return <p className="mt-2 text-xs text-muted-foreground">{t("ask.skipped", { questions: ask.questions.map((q) => q.question).join(sep) })}</p>;
  const submit = (v: ApprovalQuestionAnswers) => {
    const out: Record<string, string> = {};
    for (const q of ask.questions) {
      const a = v[q.question];
      const picked = (a?.optionIds ?? []).filter((id) => id !== "__other");
      const other = a?.otherText?.trim();
      // i18n: keep (the answer sent back to the model; a list separator in data, not UI)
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
        options: q.options.map((o) => ({ id: o.label, label: shown(o.label, rec), detail: o.description })),
        other: { id: "__other", label: t("ask.other"), placeholder: t("ask.otherPlaceholder") },
        required: true,
      }))}
      activeQuestionId={active}
      onActiveQuestionChange={setActive}
      answers={answers}
      onAnswersChange={setAnswers}
      onSubmit={submit}
      onDismiss={() => void answerAsk(m.id, null)}
      labels={{
        dismiss: t("ask.dismiss"),
        back: t("ask.back"),
        next: t("ask.next"),
        skip: t("ask.skip"),
        submit: t("ask.submit"),
        submitting: t("ask.submitting"),
        otherPlaceholder: t("ask.otherPlaceholder"),
        progress: (c, total) => `${c} / ${total}`,
      }}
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

const fileUrl = (path: string, inline = false) => `/api/agent/workspace/file?path=${encodeURIComponent(path)}${inline ? "&inline=1" : ""}`;
const FILE_ICON: [RegExp, React.ComponentType<{ className?: string }>][] = [
  [/\.(xlsx|csv)$/i, FileSpreadsheet],
  [/\.(pptx)$/i, Presentation],
  [/\.(png|jpe?g|webp|svg)$/i, FileImage],
];

/** A file the companion wrote in the workspace: open it (a PDF or a picture shows in the browser) or download it. */
export function WorkspaceFileCard({ path, className }: { path: string; className?: string }) {
  const t = useTranslations("companion");
  const Icon = FILE_ICON.find(([re]) => re.test(path))?.[1] ?? FileText;
  const viewable = /\.(pdf|png|jpe?g|webp|txt)$/i.test(path);
  const name = path.split("/").pop() ?? path;
  return (
    <ArtifactCard
      className={className}
      icon={<Icon className="size-4" />}
      title={name}
      meta={t("turn.inWorkspace", { path })}
      onOpen={() => window.open(fileUrl(path, viewable), "_blank")}
      openLabel={t("turn.open", { title: name })}
      actions={<IconButton label={t("turn.downloadFile", { name })} icon={<Download className="size-4" />} className="p-1.5" onClick={() => window.open(fileUrl(path), "_blank")} />}
    />
  );
}
