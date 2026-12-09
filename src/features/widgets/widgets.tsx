"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarClock, Check, Flame, ListTodo, Pause, Pin, Play, RotateCcw, SkipForward, Target } from "lucide-react";
import { Button, Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { formatMs, useRemainingMs, useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { PHASE_LABEL, formatClock } from "@/features/room/copy";
import { useClockFont } from "@/features/room/clock/BigClock";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useAlarms } from "@/features/alarms/store";
import { formatCountdown } from "@/features/exams";
import { SubjectDot, useSubjects } from "@/features/tasks/subjects";
import { fmtMinutes, minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { getDb, setTaskCompleted } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import type { WidgetId } from "./store";
import type { Size } from "./grid";

export interface WidgetDef {
  id: WidgetId;
  name: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  /** in grid cells: 1×1 small, 2×1 medium */
  size: Size;
  Body: React.ComponentType;
}

/** Small caption at the top of every widget. */
function Caption({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>;
}

/* ---------------- time / timer ---------------- */

function ClockBody() {
  const now = useNow();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();
  const showTimer = status !== "idle";
  const { time, ampm } = formatClock(new Date(now), hour12);
  // the button says exactly what pressing it does (after a focus it starts the break, not a focus)
  const label = status === "running" ? "暫停" : `${status === "paused" ? "繼續" : "開始"}${PHASE_LABEL[phase]}`;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
      <Caption>
        {showTimer ? (status === "paused" ? `${PHASE_LABEL[phase]}暫停中` : `${PHASE_LABEL[phase]}中`) : phase === "focus" ? "現在" : `現在 · 接下來${PHASE_LABEL[phase]}`}
      </Caption>
      <p className={cn("text-[48px] leading-none font-semibold tabular-nums", font)} suppressHydrationWarning>
        {showTimer ? formatMs(remaining) : time}
        {!showTimer && ampm && <span className="ml-1 text-[.35em]">{ampm}</span>}
      </p>
      <Toolbar label="計時" className="nook-widget-ctl mt-2">
        {showTimer && <ToolbarItem label="重設" icon={<RotateCcw />} onClick={timer.reset} />}
        <ToolbarItem label={label} icon={status === "running" ? <Pause /> : <Play />} showLabel emphasis onClick={() => timer.toggle()} />
        {showTimer && <ToolbarItem label="跳過這段" icon={<SkipForward />} onClick={timer.skip} />}
      </Toolbar>
    </div>
  );
}

/* ---------------- today ---------------- */

function TodayBody() {
  const now = useNow(60_000);
  const today = dayKey(now);
  // 60 days back is enough to count a streak of any length people actually keep
  const since = now - 60 * 86_400_000;
  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [Math.floor(since / 3_600_000)]);
  const data = useMemo(() => {
    const s = (rows ?? []).filter((x) => x.deletedAt == null);
    return { ...todayStats(s, today), streak: streak(minutesByDay(s), today) };
  }, [rows, today]);
  return (
    <div className="flex h-full flex-col">
      <Caption>今天</Caption>
      <p className="mt-1 text-2xl leading-tight font-semibold tabular-nums">{data.minutes > 0 ? fmtMinutes(Math.round(data.minutes)) : "還沒開始"}</p>
      <div className="mt-auto flex flex-col gap-0.5 text-xs text-muted-foreground">
        <span className="tabular-nums">{data.pomodoros} 顆番茄</span>
        {data.streak > 0 && (
          <span className="flex items-center gap-1 tabular-nums">
            <Flame className="size-3.5 text-[var(--nook-accent)]" aria-hidden />連續 {data.streak} 天
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------------- current task ---------------- */

function TaskBody() {
  const taskId = useTimer((s) => s.taskId);
  const task = useLiveQuery(() => (taskId ? getDb().tasks.get(taskId) : undefined), [taskId]);
  const { byId } = useSubjects();
  const live = task && !task.deletedAt ? task : null;
  if (!live)
    return (
      <div className="flex flex-col gap-2">
        <Caption>現在讀的</Caption>
        <p className="text-sm text-muted-foreground">這段還沒選任務</p>
        <Button size="sm" variant="secondary" className="nook-widget-ctl self-start" onClick={() => useRoomUi.getState().openPanel("tasks")}>
          <ListTodo className="size-4" />
          選一個
        </Button>
      </div>
    );
  const subject = live.subjectId ? byId.get(live.subjectId) : undefined;
  const est = Math.max(live.estimate, live.done);
  return (
    <div className="flex max-w-64 flex-col gap-1.5">
      <Caption>現在讀的</Caption>
      <p className={cn("flex items-center gap-2 text-base font-medium", live.completedAt && "text-muted-foreground line-through")}>
        <SubjectDot color={subject?.color} />
        <span className="truncate">{live.title}</span>
      </p>
      {est > 0 && (
        <p className="flex items-center gap-1" aria-label={`完成 ${live.done} / ${est} 顆番茄`}>
          {Array.from({ length: Math.min(est, 12) }, (_, i) => (
            <span key={i} className={cn("size-2 rounded-full", i < live.done ? "bg-[var(--nook-accent)]" : "bg-muted-foreground/30")} />
          ))}
        </p>
      )}
      {!live.completedAt && (
        <Button size="sm" variant="ghost" className="nook-widget-ctl -ml-2 self-start" onClick={() => void setTaskCompleted(live.id, true)}>
          <Check className="size-4" />
          這項做完了
        </Button>
      )}
    </div>
  );
}

/* ---------------- exam ---------------- */

function ExamBody() {
  const now = useNow(60_000);
  const rows = useLiveQuery(() => getDb().exams.toArray(), []);
  const next = (rows ?? []).filter((e) => e.deletedAt == null && e.at > now).sort((a, b) => a.at - b.at)[0];
  return (
    <div className="flex h-full flex-col">
      <Caption>考試倒數</Caption>
      {next ? (
        <>
          <p className="mt-1 truncate text-sm font-medium">{next.name}</p>
          <p className="text-lg leading-snug font-semibold tabular-nums">{formatCountdown(next.at, now)}</p>
          <p className="mt-auto text-xs text-muted-foreground">{new Date(next.at).toLocaleDateString("zh-TW", { month: "short", day: "numeric", weekday: "short" })}</p>
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">還沒有要考的試，在「任務」面板加。</p>
      )}
    </div>
  );
}

/* ---------------- pinned notes ---------------- */

function NotesBody() {
  const pins = useAlarms((s) => s.pins);
  return (
    <div className="flex max-w-72 flex-col gap-1.5">
      <Caption>便利貼</Caption>
      {pins.length ? (
        <ul className="flex flex-col gap-1">
          {pins.slice(0, 4).map((p) => (
            <li key={p.id} className="flex items-start gap-2 text-sm">
              <Pin className="mt-0.5 size-3.5 shrink-0 rotate-45 text-muted-foreground" aria-hidden />
              <span className="truncate">{p.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Button size="sm" variant="secondary" className="nook-widget-ctl self-start" onClick={() => useRoomUi.getState().setSettings(true, "alarms")}>
          <Pin className="size-4" />
          釘一句話
        </Button>
      )}
    </div>
  );
}

export const WIDGETS: WidgetDef[] = [
  { id: "clock", name: "時間與計時", desc: "現在幾點；計時中顯示剩下的時間和控制", icon: CalendarClock, size: { w: 2, h: 1 }, Body: ClockBody },
  { id: "today", name: "今天", desc: "今天專注了多久、幾顆番茄、連續幾天", icon: Flame, size: { w: 1, h: 1 }, Body: TodayBody },
  { id: "task", name: "現在讀的", desc: "這段計時選的任務和進度", icon: Target, size: { w: 2, h: 1 }, Body: TaskBody },
  { id: "exam", name: "考試倒數", desc: "最近的一場考試還有多久", icon: CalendarClock, size: { w: 1, h: 1 }, Body: ExamBody },
  { id: "notes", name: "便利貼", desc: "釘在畫面上的話", icon: Pin, size: { w: 2, h: 1 }, Body: NotesBody },
];
