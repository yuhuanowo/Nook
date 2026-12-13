"use client";

import { useEffect, useRef, useState } from "react";
import { BookMarked, ClipboardCheck, Hourglass, NotebookPen } from "lucide-react";
import { Button, Progress, toast } from "@yuhuanowo/yunui";
import { AgentTimeline, ArtifactCard, type AgentTimelineEntry } from "@yuhuanowo/yunui/ai";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import type { Artifact } from "@/lib/agent/protocol";
import { refreshThread, useChat } from "@/features/agent/chat";
import { useRoomUi } from "@/features/room/store";
import { useSessionUser } from "@/lib/auth/session-client";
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

const ICON = { pack: <BookMarked />, note: <NotebookPen />, quiz: <ClipboardCheck /> } as const;

/** The card a background job leaves in the thread. */
export function JobCard({ id, title, kind }: { id: string; title: string; kind: "pack" | "note" | "quiz" }) {
  const job = useJob(id);
  const done = job?.steps.filter((s) => s.state === "done").length ?? 0;
  const total = job?.steps.length ?? 0;
  const status = job?.status ?? "running";
  const a = job?.result?.artifact;
  const blocks: AgentTimelineEntry[] = (job?.steps ?? []).map((s, i) => ({
    kind: "task",
    id: `${id}-${i}`,
    label: s.label,
    status: s.state === "pending" ? "pending" : s.state === "running" ? "running" : s.state === "failed" ? "failed" : "done",
    ...(s.detail ? { details: [{ id: `${id}-${i}-d`, label: s.detail }] } : {}),
  }));
  return (
    <div className="mt-3 rounded-2xl border border-border bg-card" data-job={id} data-status={status}>
      <div className="flex items-center gap-3 px-3 py-2.5">
        <IconTile size={32}>{status === "running" ? <Hourglass /> : ICON[kind]}</IconTile>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {status === "running"
              ? `在背景整理 · ${done}/${total || "…"} · 你可以先做別的，好了會跟你說`
              : status === "done"
                ? "整理好了"
                : status === "cancelled"
                  ? "停下來了"
                  : `沒做完：${job?.error ?? ""}`}
          </p>
        </div>
        {status === "running" && (
          <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" onClick={() => void cancelJob(id)}>
            停止
          </Button>
        )}
      </div>
      {status === "running" && (
        <div className="px-3 pb-2">
          <Progress value={Math.max(4, Math.round(((done + 0.5) / Math.max(1, total)) * 100))} className="h-1 bg-foreground/10" aria-label={`${title} 進度`} />
        </div>
      )}
      {blocks.length > 0 && (
        <div className="border-t border-border px-2 py-1.5">
          <AgentTimeline
            blocks={blocks}
            active={status === "running"}
            defaultOpen={status === "running"}
            labels={{
              summary: () => (status === "running" ? `做到第 ${Math.min(done + 1, total)} 步，共 ${total} 步` : `${total} 個步驟`),
              completed: "完成",
              failed: "失敗",
              cancelled: "停止",
              pending: "等待中",
              running: "進行中",
            }}
          />
        </div>
      )}
      {a && a.kind === "quiz" ? (
        <div className="border-t border-border p-2">
          <Quiz id={a.id} className="border-0" />
        </div>
      ) : a ? (
        <div className="border-t border-border p-2">
          <ArtifactCard
            className="border-0 bg-transparent"
            icon={ICON[a.kind]}
            title={a.title}
            meta={`${a.kind === "pack" ? "複習包" : "筆記"} · 存在資料夾`}
            onOpen={() => useStudyDoc.getState().open(a.id)}
            openLabel={`打開「${a.title}」`}
          />
        </div>
      ) : null}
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
  const ok = j.status === "done";
  const text = ok ? `「${j.title}」整理好了，放在資料夾。` : j.status === "cancelled" ? `「${j.title}」停下來了。` : `「${j.title}」沒做完：${j.error ?? "出了點問題"}`;
  const open = useRoomUi.getState().panel === "companion";
  if (open) toast.success(text);
  else useChat.getState().set({ bubble: { id: j.id, label: "背景工作", text } });
  if (j.threadId && useChat.getState().threadId === j.threadId) await refreshThread();
  window.dispatchEvent(new Event("nook:study-changed"));
  await fetch(`/api/study/jobs/${j.id}`, { method: "PATCH" }).catch(() => {});
}

type Delivery = { id: string; kind: string; text: string; action: { label: string; kind: "mistakes_quiz" | "open_companion" | "open_cards" } | null; threadId: string | null };

/** 單字卡 still 不熟 (on this device: the cards live in the widget). */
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
      let text = d.text;
      const action = d.action;
      if (d.kind === "review_due") {
        const n = weakCards();
        if (action?.kind === "open_cards") {
          if (!n) return void seen(d.id);
          text = `還有 ${n} 張單字卡不熟，翻一輪吧。`;
        } else if (n) text += `另外還有 ${n} 張單字卡不熟。`;
      }
      if (useChat.getState().bubble) return; // one at a time: the next check shows it
      useChat
        .getState()
        .set({
          bubble: {
            id: d.id,
            label: d.kind === "daily_review" ? "每日回顧" : d.kind === "weekly_plan" ? "每週計畫檢查" : "複習提醒",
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
