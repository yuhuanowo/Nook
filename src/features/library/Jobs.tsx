"use client";

import { WorkspaceFileCard } from "@/features/agent/Turn";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@yuhuanowo/yunui";
import { AgentJobCard, ArtifactCard, ArtifactKindIcon, type AgentTimelineTaskBlock } from "@yuhuanowo/yunui/ai";
import type { Artifact } from "@/lib/agent/protocol";
import { refreshThread, useChat } from "@/features/agent/chat";
import { timelineLabels, type StepT } from "@/features/agent/steps";
import { tr } from "@/i18n/translator";
import { useRoomUi } from "@/features/room/store";
import { useSessionUser } from "@/lib/auth/session-client";
import { kindLine, type LibT } from "./items";
import { typeOf, useWidgets } from "@/features/widgets/store";
import { cancelJob, type LibJob } from "./api";
import { useStudyDoc } from "./doc-store";
import { Quiz } from "./Quiz";

/*
 * Background study work (B3) on the page: the card in the thread that follows one job (its steps,
 * progress, and the result when it lands), and a watcher that notices a job finishing while the
 * student is elsewhere in Nook and says so by the companion's dock icon.
 */

type Job = LibJob & { threadId: string | null; result: { artifact?: Artifact } | null };

const fetchJob = (id: string) =>
  fetch(`/api/study/jobs/${id}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j?.job as Job | undefined) ?? null)
    .catch(() => null);

/** Follow one job: every 2 s while it runs. */
function useJob(id: string) {
  const [job, setJob] = useState<Job | null>(null);
  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const j = await fetchJob(id);
      if (!alive) return;
      if (j) setJob(j);
      if (!j || j.status === "running") t = setTimeout(tick, 2000);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [id]);
  return job;
}

/** The card a background job leaves in the thread. */
export function JobCard({ id, title, kind }: { id: string; title: string; kind: "pack" | "note" | "quiz" }) {
  const t = useTranslations("library");
  const tc = useTranslations("companion") as unknown as StepT;
  const job = useJob(id);
  const done = job?.steps.filter((s) => s.state === "done").length ?? 0;
  const total = job?.steps.length ?? 0;
  const status = job?.status ?? "running";
  const a = job?.result?.artifact;
  const blocks: AgentTimelineTaskBlock[] = (job?.steps ?? []).map((s, i) => ({
    kind: "task",
    id: `${id}-${i}`,
    label: s.label,
    status: s.state === "pending" ? "pending" : s.state === "running" ? "running" : s.state === "failed" ? "failed" : "done",
    ...(s.detail ? { details: [{ id: `${id}-${i}-d`, label: s.detail }] } : {}),
  }));
  return (
    <div className="mt-3" data-job={id} data-status={status}>
      <AgentJobCard
        title={title}
        icon={status === "running" ? undefined : <ArtifactKindIcon kind={kind} />}
        status={status}
        done={done}
        total={total}
        statusText={
          status === "running"
            ? t("jobs.running", { done, total: total || "…" })
            : status === "done"
              ? t("jobs.done")
              : status === "cancelled"
                ? t("jobs.stopped")
                : t("jobs.failed", { error: job?.error ?? "" })
        }
        onCancel={() => void cancelJob(id)}
        steps={blocks}
        labels={{
          ...timelineLabels(tc),
          cancelled: t("files.cancel"),
          cancel: t("files.cancel"),
          progress: t("jobs.progress", { title }),
          summary: () => (status === "running" ? t("jobs.summaryRunning", { step: Math.min(done + 1, total), total }) : t("jobs.summaryDone", { total })),
        }}
        result={
          a && a.kind === "quiz" ? (
            <Quiz id={a.id} className="border-0" />
          ) : a && a.kind === "file" ? (
            <WorkspaceFileCard path={a.path ?? a.title} className="border-0 bg-transparent" />
          ) : a ? (
            <ArtifactCard
              className="border-0 bg-transparent"
              kind={a.kind as "note" | "pack"}
              title={a.title}
              meta={`${kindLine(a.kind as "note" | "pack", t as LibT)} · ${t("savedInFolder")}`}
              onOpen={() => useStudyDoc.getState().open(a.id)}
              openLabel={t("open", { title: a.title })}
            />
          ) : undefined
        }
      />
    </div>
  );
}

/**
 * Notices a background job finishing while the student is doing something else: the companion's
 * bubble says so (or a toast while its panel is open), and the thread picks up the result.
 */
export function JobWatcher() {
  const signedIn = useSessionUser((s) => !!s.user);
  const watching = useRef(new Map<string, string>());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    // jobs already running when the page opened (started on another device, or before a reload)
    void fetch("/api/study/jobs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { jobs?: Job[] } | null) => {
        if (!alive || !j?.jobs) return;
        for (const x of j.jobs) if (x.status === "running" && x.kind.startsWith("study-")) watching.current.set(x.id, x.title);
        // finished while the page was closed, not shown yet
        for (const x of j.jobs) if (x.status !== "running" && !x.seen && x.kind.startsWith("study-")) void announce(x);
        setTick((n) => n + 1);
      });
    const started = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; title: string }>).detail;
      watching.current.set(d.id, d.title);
      setTick((n) => n + 1);
    };
    window.addEventListener("nook:job-started", started);
    return () => {
      alive = false;
      window.removeEventListener("nook:job-started", started);
    };
  }, [signedIn]);

  useEffect(() => {
    if (!watching.current.size) return;
    const t = setInterval(async () => {
      for (const id of [...watching.current.keys()]) {
        const j = await fetchJob(id);
        if (!j || j.status === "running") continue;
        watching.current.delete(id);
        void announce(j);
      }
      if (!watching.current.size) clearInterval(t);
    }, 4000);
    return () => clearInterval(t);
  }, [tick]);

  return null;
}

async function announce(j: Job) {
  const L = tr("library");
  const ok = j.status === "done";
  const text = ok
    ? L("jobs.announceDone", { title: j.title })
    : j.status === "cancelled"
      ? L("jobs.announceStopped", { title: j.title })
      : L("jobs.announceFailed", { title: j.title, error: j.error ?? L("jobs.somethingWrong") });
  const open = useRoomUi.getState().panel === "companion";
  if (open) toast.success(text);
  else useChat.getState().set({ bubble: { id: j.id, label: L("jobs.bubble"), text } });
  if (j.threadId && useChat.getState().threadId === j.threadId) await refreshThread();
  window.dispatchEvent(new Event("nook:study-changed"));
  await fetch(`/api/study/jobs/${j.id}`, { method: "PATCH" }).catch(() => {});
}

type Delivery = { id: string; kind: string; text: string; action: { label: string; kind: "mistakes_quiz" | "open_companion" | "open_cards" } | null; threadId: string | null };

/** the flashcards still not solid (on this device: the cards live in the widget). */
function weakCards(): number {
  const data = useWidgets.getState().data;
  return Object.entries(data)
    .filter(([k]) => typeOf(k) === "cards")
    .reduce((n, [, v]) => n + (Array.isArray(v) ? (v as { known?: boolean }[]).filter((c) => !c.known).length : 0), 0);
}

const COMMAND = { mistakes_quiz: "mistakes", open_companion: "open", open_cards: "cards" } as const;

/**
 * Reminders the student turned on (每日回顧, 每週計畫檢查, 複習提醒): asks the server what they
 * said (which also catches up on ones missed while no server ran), and shows the newest as the
 * companion's bubble. A review reminder adds the 單字卡 still 不熟 on this device; with none due
 * at all it stays quiet.
 */
export function ReminderWatcher() {
  const signedIn = useSessionUser((s) => !!s.user);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const check = async () => {
      const r = await fetch("/api/study/schedules/inbox", { cache: "no-store" }).catch(() => null);
      if (!alive || !r?.ok) return;
      const { deliveries } = (await r.json()) as { deliveries: Delivery[] };
      for (const d of deliveries.slice(1)) void seen(d.id);
      const d = deliveries[0];
      if (!d) return;
      const L = tr("library");
      let text = d.text;
      const action = d.action;
      if (d.kind === "review_due") {
        const n = weakCards();
        if (action?.kind === "open_cards") {
          if (!n) return void seen(d.id);
          text = L("reminder.cardsDue", { count: n });
        } else if (n) text += L("reminder.moreCards", { count: n });
      }
      if (useChat.getState().bubble) return; // one at a time: the next check shows it
      useChat.getState().set({
        bubble: {
          id: d.id,
          label: d.kind === "daily_review" ? L("reminder.dailyReview") : d.kind === "weekly_plan" ? L("reminder.weeklyPlan") : L("reminder.review"),
          text,
          ...(action ? { action: { label: action.label, command: COMMAND[action.kind] } } : {}),
        },
      });
      if (d.threadId && useChat.getState().threadId === d.threadId) void refreshThread();
      void seen(d.id);
    };
    void check();
    const t = setInterval(() => void check(), 5 * 60_000);
    const focus = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", focus);
    window.addEventListener("nook:reminders-check", check);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", focus);
      window.removeEventListener("nook:reminders-check", check);
    };
  }, [signedIn]);
  return null;
}

const seen = (id: string) => fetch("/api/study/schedules/inbox", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
