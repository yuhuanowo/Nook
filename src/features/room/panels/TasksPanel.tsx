"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ListChecks, Minus, Plus, Target, Trash2 } from "lucide-react";
import { Checkbox, EmptyState, IconButton, Input, cn, toast } from "@yuhuanowo/yunui";
import { SubjectDot, SubjectPicker, useSubjects } from "@/features/tasks/subjects";
import { useTimer } from "@/features/timer/store";
import { createTask, getDb, setTaskCompleted, softDelete, updateTask } from "@/lib/db/local";
import { dayKey, type Task } from "@/lib/db/types";
import { hhmm } from "../copy";
import { useRoomPrefs } from "../store";
import { PanelHeader } from "./PanelHeader";
import { ExamCountdown } from "@/features/exams";

/** Today's list. Estimates are in pomodoros; the footer turns them into "done by". */
export function TasksPanel() {
  const today = dayKey(Date.now());
  const rows = useLiveQuery(() => getDb().tasks.where("day").equals(today).toArray(), [today]);
  const subjects = useSubjects();
  const minutes = useTimer((s) => s.minutes);
  const linked = useTimer((s) => s.taskId);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState<string | null>(null);

  const list = useMemo(
    () =>
      (rows ?? [])
        .filter((t) => t.deletedAt == null)
        .sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt) || a.order - b.order),
    [rows],
  );
  const open = list.filter((t) => !t.completedAt);
  const left = open.reduce((n, t) => n + Math.max(0, t.estimate - t.done), 0);
  const leftMin = left * (minutes.focus + minutes.short);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = title.trim();
    if (!v) return;
    setTitle("");
    await createTask({ title: v, day: today, subjectId });
  };

  const remove = async (t: Task) => {
    await softDelete("tasks", t.id);
    toast.info(`已刪除「${t.title}」`);
  };

  return (
    <div>
      <PanelHeader title="今天的任務" meta={list.length > 0 ? `${list.length - open.length} / ${list.length} 完成` : undefined} />

      {rows !== undefined && list.length === 0 ? (
        <EmptyState icon={<ListChecks className="size-5" />} title="今天還沒有任務" description="寫下第一件要讀的，按 Enter 加入。" />
      ) : (
        <ul className="-mx-1 flex max-h-[min(46vh,380px)] flex-col overflow-y-auto">
          {list.map((t) => {
            const subject = t.subjectId ? subjects.byId.get(t.subjectId) : undefined;
            const done = !!t.completedAt;
            const isLinked = linked === t.id;
            return (
              <li key={t.id} className={cn("group flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-muted", isLinked && "bg-muted")}>
                <Checkbox checked={done} onCheckedChange={(v) => void setTaskCompleted(t.id, v)} aria-label={`完成：${t.title}`} />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm", done && "text-muted-foreground line-through")}>{t.title}</p>
                  {subject && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <SubjectDot color={subject.color} />
                      {subject.name}
                    </p>
                  )}
                </div>
                {!done && (
                  <div className="flex items-center text-xs text-muted-foreground tabular-nums">
                    <IconButton
                      label="少一個番茄"
                      icon={<Minus className="size-3" />}
                      onClick={() => void updateTask(t.id, { estimate: Math.max(1, t.estimate - 1) })}
                      className="p-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100"
                    />
                    <span title="已完成 / 預估番茄數">
                      {t.done}/{t.estimate}
                    </span>
                    <IconButton
                      label="多一個番茄"
                      icon={<Plus className="size-3" />}
                      onClick={() => void updateTask(t.id, { estimate: Math.min(12, t.estimate + 1) })}
                      className="p-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100"
                    />
                  </div>
                )}
                {!done && (
                  <IconButton
                    label={isLinked ? "取消連結計時器" : "用計時器專注這項"}
                    icon={<Target className="size-4" />}
                    onClick={() => useTimer.getState().linkTask(isLinked ? undefined : t.id, t.subjectId ?? undefined)}
                    className={cn("p-1.5", isLinked && "text-foreground")}
                  />
                )}
                <IconButton
                  label="刪除"
                  icon={<Trash2 className="size-4" />}
                  onClick={() => void remove(t)}
                  className="p-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                />
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={add} className="mt-3 flex items-center gap-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="新增任務…" aria-label="新增任務" className="min-w-0 flex-1" />
        <SubjectPicker value={subjectId} onChange={setSubjectId} />
      </form>
      <div className="mt-3 -ml-1 sm:hidden">
        <ExamCountdown />
      </div>
      {left > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          還有 {left} 個番茄，照這個步調 <span className="text-foreground">{hhmm(Date.now() + leftMin * 60_000, hour12)}</span> 左右讀完
        </p>
      )}
    </div>
  );
}
