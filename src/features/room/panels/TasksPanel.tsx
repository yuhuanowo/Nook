"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Minus, Plus, Target, Trash2 } from "lucide-react";
import { Button, Checkbox, IconButton, Input, cn, toast } from "@yuhuanowo/yunui";
import { SubjectDot, SubjectPicker, useSubjects } from "@/features/tasks/subjects";
import { useTimer } from "@/features/timer/store";
import { createTask, getDb, setTaskCompleted, softDelete, updateTask } from "@/lib/db/local";
import { dayKey, type Task } from "@/lib/db/types";
import { hhmm } from "../copy";
import { useRoomPrefs } from "../store";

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
      <div className="mb-3.5 flex items-baseline justify-between">
        <h2 className="text-lg font-bold tracking-tight">今天要讀的</h2>
        {list.length > 0 && (
          <span className="text-[13px] text-white/50">
            {list.length - open.length}/{list.length} 完成
          </span>
        )}
      </div>

      {rows !== undefined && list.length === 0 ? (
        <p className="rounded-[12px] border border-dashed border-white/12 px-4 py-5 text-center text-sm text-white/55">
          今天還沒排任務。寫下第一件要讀的，按 Enter 加入。
        </p>
      ) : (
        <ul className="flex max-h-[min(46vh,380px)] flex-col gap-2 overflow-y-auto pr-0.5">
          {list.map((t) => {
            const subject = t.subjectId ? subjects.byId.get(t.subjectId) : undefined;
            const done = !!t.completedAt;
            return (
              <li key={t.id} className={cn("nook-row group", linked === t.id && "border-[var(--nook-accent)]/60")}>
                <Checkbox
                  checked={done}
                  onCheckedChange={(v) => void setTaskCompleted(t.id, v)}
                  aria-label={`完成：${t.title}`}
                />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-[15px]", done && "text-white/40 line-through")}>{t.title}</p>
                  {subject && (
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/55">
                      <SubjectDot color={subject.color} />
                      {subject.name}
                    </p>
                  )}
                </div>
                {!done && (
                  <div className="flex items-center gap-0.5 text-[13px] tabular-nums text-white/60">
                    <IconButton
                      label="少一個番茄"
                      icon={<Minus className="size-3.5" />}
                      onClick={() => void updateTask(t.id, { estimate: Math.max(1, t.estimate - 1) })}
                      className="p-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    />
                    <span title="已完成 / 預估番茄數">
                      {t.done}/{t.estimate}
                    </span>
                    <IconButton
                      label="多一個番茄"
                      icon={<Plus className="size-3.5" />}
                      onClick={() => void updateTask(t.id, { estimate: Math.min(12, t.estimate + 1) })}
                      className="p-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    />
                  </div>
                )}
                {!done && (
                  <IconButton
                    label={linked === t.id ? "取消連結計時器" : "用計時器專注這項"}
                    icon={<Target className={cn("size-4", linked === t.id && "text-[var(--nook-accent)]")} />}
                    onClick={() => useTimer.getState().linkTask(linked === t.id ? undefined : t.id, t.subjectId ?? undefined)}
                    className="p-1.5"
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
        <SubjectPicker value={subjectId} onChange={setSubjectId} />
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="新增一項，例如：物理 第 3 章"
          aria-label="新增任務"
          className="text-base"
        />
        <Button type="submit" variant="secondary" disabled={!title.trim()}>
          新增
        </Button>
      </form>
      {left > 0 && (
        <p className="mt-3 text-[13px] text-white/55">
          還有 {left} 個番茄（約 {leftMin} 分鐘），照這個速度約{" "}
          <b className="font-semibold text-white">{hhmm(Date.now() + leftMin * 60_000, hour12)}</b> 讀完
        </p>
      )}
    </div>
  );
}
