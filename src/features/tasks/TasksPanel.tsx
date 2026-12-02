"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Reorder, useDragControls } from "motion/react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine, GripVertical, Minus, Plus, Target, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useTimer } from "@/features/timer/store";
import { createTask, getDb, reorderTask, restore, setTaskCompleted, softDelete, updateTask } from "@/lib/db/local";
import { dayKey, type Task } from "@/lib/db/types";
import { cn } from "@/lib/utils";
import { SubjectPicker, SubjectsManager } from "./subjects";

const ACCENT = "#ffc27a";
const FOCUS = "#ff8f73";

/** "預計 17:40 完成" = now + remaining pomodoros × (focus + break). */
export function estimateFinish(remainingPomodoros: number, focusMin: number, breakMin: number, now: number) {
  if (remainingPomodoros <= 0) return null;
  const t = new Date(now + remainingPomodoros * (focusMin + breakMin) * 60_000);
  const hm = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
  const nextDay = dayKey(t) !== dayKey(now);
  return `預計 ${nextDay ? "明天 " : ""}${hm} 完成`;
}

function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function TasksPanel({ className }: { className?: string }) {
  const now = useMinuteClock();
  const today = dayKey(now);
  const [view, setView] = useState<"today" | "backlog">("today");
  const [title, setTitle] = useState("");
  const [addSubject, setAddSubject] = useState<string | null>(null);
  const [draft, setDraft] = useState<string[] | null>(null);
  const draftRef = useRef<string[] | null>(null);

  const rows = useLiveQuery(() => getDb().tasks.toArray(), []);
  const linkedId = useTimer((s) => s.taskId);
  const minutes = useTimer((s) => s.minutes);

  const all = useMemo(() => (rows ?? []).filter((t) => t.deletedAt == null), [rows]);
  const list = useMemo(
    () =>
      all
        .filter((t) => (view === "today" ? t.day === today : t.day == null))
        .sort((a, b) => a.order - b.order),
    [all, view, today],
  );
  const backlogCount = useMemo(() => all.filter((t) => t.day == null && !t.completedAt).length, [all]);
  const taskMap = useMemo(() => new Map(list.map((t) => [t.id, t] as const)), [list]);
  const ids = draft ?? list.map((t) => t.id);

  const todays = all.filter((t) => t.day === today);
  const remaining = todays.reduce((n, t) => (t.completedAt ? n : n + Math.max(0, t.estimate - t.done)), 0);
  const doneCount = todays.filter((t) => t.completedAt).length;
  const finish = estimateFinish(remaining, minutes.focus, minutes.short, now);

  const add = async () => {
    const t = title.trim();
    if (!t) return;
    setTitle("");
    await createTask({ title: t, day: view === "today" ? today : null, subjectId: addSubject });
  };

  const persistOrder = async (order: string[], id: string) => {
    const i = order.indexOf(id);
    if (i >= 0) {
      const prev = taskMap.get(order[i - 1])?.order;
      const next = taskMap.get(order[i + 1])?.order;
      await reorderTask(id, prev, next);
    }
    draftRef.current = null;
    setDraft(null);
  };

  const moveBy = (id: string, delta: number) => {
    const order = [...ids];
    const i = order.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    draftRef.current = order;
    setDraft(order);
    void persistOrder(order, id);
  };

  const remove = async (t: Task) => {
    await softDelete("tasks", t.id);
    if (linkedId === t.id) useTimer.getState().linkTask(undefined, undefined);
    toast("已刪除任務", {
      description: t.title,
      action: { label: "復原", onClick: () => void restore("tasks", t.id) },
    });
  };

  const linked = linkedId ? all.find((t) => t.id === linkedId) : undefined;

  return (
    <section className={cn("flex flex-col gap-2.5 text-sm text-white/90", className)} aria-label="任務">
      <header className="flex items-center gap-1">
        <div role="tablist" aria-label="任務範圍" className="flex rounded-lg bg-white/5 p-0.5">
          {(["today", "backlog"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              type="button"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#ffc27a]/60",
                view === v ? "bg-white/15 text-white" : "text-white/55 hover:text-white/80",
              )}
            >
              {v === "today" ? "今天" : `待辦池${backlogCount ? ` ${backlogCount}` : ""}`}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <SubjectsManager />
      </header>

      {linked && (
        <div
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs"
          style={{ background: `${FOCUS}22`, color: FOCUS }}
        >
          <Target className="size-3.5 shrink-0" />
          <span className="truncate">專注中：{linked.title}</span>
          <button
            type="button"
            onClick={() => useTimer.getState().linkTask(undefined, undefined)}
            className="ml-auto shrink-0 rounded px-1 text-[11px] underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#ff8f73]/60"
          >
            取消
          </button>
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <SubjectPicker value={addSubject} onChange={setAddSubject} />
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && void add()}
          placeholder={view === "today" ? "今天要做什麼？按 Enter 新增" : "加入待辦池"}
          aria-label="新任務"
          className="h-8 border-white/10 bg-white/5 text-sm text-white placeholder:text-white/40"
        />
      </div>

      {rows === undefined ? null : list.length === 0 ? (
        <p className="py-4 text-center text-xs text-white/45">
          {view === "today" ? "今天還沒有任務，寫下第一件事。" : "待辦池是空的。"}
        </p>
      ) : (
        <Reorder.Group
          axis="y"
          values={ids}
          onReorder={(o) => {
            draftRef.current = o;
            setDraft(o);
          }}
          className="flex max-h-72 flex-col gap-1 overflow-y-auto pr-0.5"
        >
          {ids.map((id) => {
            const t = taskMap.get(id);
            if (!t) return null;
            return (
              <TaskItem
                key={id}
                task={t}
                linked={linkedId === id}
                inBacklog={view === "backlog"}
                today={today}
                onDragEnd={() => draftRef.current && void persistOrder(draftRef.current, id)}
                onMove={(d) => moveBy(id, d)}
                onDelete={() => void remove(t)}
              />
            );
          })}
        </Reorder.Group>
      )}

      {view === "today" && todays.length > 0 && (
        <footer className="flex items-center justify-between border-t border-white/10 pt-2 text-xs text-white/60">
          <span>
            已完成 {doneCount}/{todays.length} · 剩 {remaining} 顆番茄
          </span>
          <span style={{ color: finish ? ACCENT : undefined }}>{finish ?? "全部完成"}</span>
        </footer>
      )}
    </section>
  );
}

function TaskItem({
  task: t,
  linked,
  inBacklog,
  today,
  onDragEnd,
  onMove,
  onDelete,
}: {
  task: Task;
  linked: boolean;
  inBacklog: boolean;
  today: string;
  onDragEnd: () => void;
  onMove: (delta: number) => void;
  onDelete: () => void;
}) {
  const controls = useDragControls();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(t.title);
  const done = !!t.completedAt;

  const commit = () => {
    const v = text.trim();
    setEditing(false);
    if (v && v !== t.title) void updateTask(t.id, { title: v });
    else setText(t.title);
  };

  return (
    <Reorder.Item
      as="li"
      value={t.id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      whileDrag={{ scale: 1.02, boxShadow: "0 8px 24px rgba(0,0,0,.4)" }}
      transition={{ duration: 0.2 }}
      className={cn(
        "relative flex flex-col gap-1 rounded-lg border bg-white/5 px-1.5 py-1.5",
        linked ? "border-[#ff8f73]/60" : "border-white/10",
      )}
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label="拖曳排序（Alt+↑/↓ 可用鍵盤調整）"
          onPointerDown={(e) => controls.start(e)}
          onKeyDown={(e) => {
            if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
              e.preventDefault();
              onMove(e.key === "ArrowUp" ? -1 : 1);
            }
          }}
          className="cursor-grab touch-none rounded text-white/35 outline-none hover:text-white/70 focus-visible:ring-2 focus-visible:ring-[#ffc27a]/60 active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
        <Checkbox
          checked={done}
          onCheckedChange={(c) => void setTaskCompleted(t.id, !!c)}
          aria-label={done ? "標示為未完成" : "標示為完成"}
          className="border-white/30 data-checked:border-[#ffc27a] data-checked:bg-[#ffc27a] data-checked:text-black"
        />
        {editing ? (
          <Input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) commit();
              if (e.key === "Escape") {
                setText(t.title);
                setEditing(false);
              }
            }}
            aria-label="編輯任務"
            className="h-7 flex-1 border-white/20 bg-white/10 text-sm text-white"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setText(t.title);
              setEditing(true);
            }}
            title="點擊編輯"
            className={cn(
              "min-w-0 flex-1 truncate rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-[#ffc27a]/60",
              done && "text-white/40 line-through",
            )}
          >
            {t.title}
          </button>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="刪除任務"
          onClick={onDelete}
          className="text-white/45 hover:bg-white/10 hover:text-white"
        >
          <Trash2 />
        </Button>
      </div>

      <div className="flex items-center gap-1.5 pl-6">
        <SubjectPicker value={t.subjectId} onChange={(id) => void updateTask(t.id, { subjectId: id })} />
        <div className="flex items-center gap-0.5 text-[11px] text-white/70" role="group" aria-label="預估番茄數">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="減少預估"
            disabled={t.estimate <= 1}
            onClick={() => void updateTask(t.id, { estimate: Math.max(1, t.estimate - 1) })}
            className="size-5 text-white/60 hover:bg-white/10 hover:text-white"
          >
            <Minus />
          </Button>
          <span className="min-w-8 text-center tabular-nums" aria-live="polite">
            <span style={{ color: t.done > 0 ? FOCUS : undefined }}>{t.done}</span>/{t.estimate} 顆
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="增加預估"
            disabled={t.estimate >= 20}
            onClick={() => void updateTask(t.id, { estimate: t.estimate + 1 })}
            className="size-5 text-white/60 hover:bg-white/10 hover:text-white"
          >
            <Plus />
          </Button>
        </div>
        <div className="flex-1" />
        {inBacklog ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => void updateTask(t.id, { day: today })}
            className="text-[#ffc27a] hover:bg-white/10 hover:text-[#ffc27a]"
          >
            <ArrowUpFromLine /> 移到今天
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="移到待辦池"
              title="移到待辦池"
              onClick={() => void updateTask(t.id, { day: null })}
              className="text-white/45 hover:bg-white/10 hover:text-white"
            >
              <ArrowDownToLine />
            </Button>
            {!done && (
              <Button
                variant="ghost"
                size="xs"
                aria-pressed={linked}
                onClick={() =>
                  useTimer.getState().linkTask(linked ? undefined : t.id, linked ? undefined : (t.subjectId ?? undefined))
                }
                className={cn(
                  "hover:bg-white/10",
                  linked ? "text-[#ff8f73] hover:text-[#ff8f73]" : "text-white/75 hover:text-white",
                )}
              >
                <Target /> {linked ? "專注中" : "專注這件"}
              </Button>
            )}
          </>
        )}
      </div>
    </Reorder.Item>
  );
}
