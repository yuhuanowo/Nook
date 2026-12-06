"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { GripVertical, ListChecks, Minus, Plus, Target, Trash2 } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Checkbox, EmptyState, IconButton, Input, cn, toast } from "@yuhuanowo/yunui";
import { SubjectDot, SubjectPicker, useSubjects } from "@/features/tasks/subjects";
import { useTimer } from "@/features/timer/store";
import { createTask, getDb, reorderTask, setTaskCompleted, softDelete, updateTask } from "@/lib/db/local";
import { dayKey, type Task } from "@/lib/db/types";
import { hhmm } from "../copy";
import { useRoomPrefs } from "../store";
import { PanelHeader } from "./PanelHeader";
import { useNow } from "@/lib/useNow";
import { ExamCountdown } from "@/features/exams";

/** Today's list. Estimates are in pomodoros; the footer turns them into "done by". */
export function TasksPanel() {
  const now = useNow(60_000);
  const today = dayKey(now);
  const rows = useLiveQuery(() => getDb().tasks.where("day").equals(today).toArray(), [today]);
  const subjects = useSubjects();
  const minutes = useTimer((s) => s.minutes);
  const linked = useTimer((s) => s.taskId);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState<string | null>(null);

  // the latest thing written after a focus on each task
  const notes = useLiveQuery(async () => {
    const ids = (rows ?? []).map((t) => t.id);
    if (!ids.length) return new Map<string, string>();
    const ss = await getDb().sessions.where("taskId").anyOf(ids).toArray();
    const m = new Map<string, { note: string; at: number }>();
    for (const x of ss) if (x.note && !x.deletedAt && (m.get(x.taskId!)?.at ?? 0) < x.endedAt) m.set(x.taskId!, { note: x.note, at: x.endedAt });
    return new Map([...m].map(([k, v]) => [k, v.note]));
  }, [rows]);
  const list = useMemo(
    () =>
      (rows ?? [])
        .filter((t) => t.deletedAt == null)
        .sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt) || a.order - b.order),
    [rows],
  );
  const open = list.filter((t) => !t.completedAt);
  const openIds = open.map((t) => t.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = openIds.indexOf(String(active.id));
    const to = openIds.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const moved = arrayMove(open, from, to);
    void reorderTask(String(active.id), moved[to - 1]?.order, moved[to + 1]?.order);
  };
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
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToParent]} onDragEnd={onDragEnd}>
          <SortableContext items={openIds} strategy={verticalListSortingStrategy}>
            <ul className="-mx-1 flex max-h-[min(46vh,380px)] flex-col overflow-y-auto">
              {list.map((t) => (
                <TaskRow key={t.id} t={t} sortable={!t.completedAt} subject={t.subjectId ? subjects.byId.get(t.subjectId) : undefined} note={notes?.get(t.id)} linked={linked === t.id} onRemove={remove} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <form onSubmit={add} className="mt-3 flex items-center gap-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="新增任務…" aria-label="新增任務" className="min-w-0 flex-1" />
        <SubjectPicker value={subjectId} onChange={setSubjectId} />
        {/* a real submit button: with two text fields, Enter only submits when one exists */}
        <IconButton type="submit" label="加入任務" icon={<Plus className="size-4" />} disabled={!title.trim()} className="shrink-0" />
      </form>
      <div className="mt-3 -ml-1 sm:hidden">
        <ExamCountdown />
      </div>
      {left > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          還有 {left} 個番茄，照這個步調 <span className="text-foreground">{hhmm(now + leftMin * 60_000, hour12)}</span> 左右讀完
        </p>
      )}
    </div>
  );
}

function TaskRow({ t, sortable, subject, note, linked: isLinked, onRemove: remove }: { t: Task; sortable: boolean; subject?: { name: string; color: string }; note?: string; linked: boolean; onRemove: (t: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: t.id, disabled: !sortable });
  const done = !!t.completedAt;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("group relative flex items-center gap-2 rounded-lg py-1.5 pr-2 pl-0.5 hover:bg-muted", isLinked && "bg-muted", isDragging && "z-10 bg-muted shadow-md")}
    >
      {sortable ? (
        <IconButton
          label="拖曳排序（也可以按空白鍵後用方向鍵）"
          icon={<GripVertical className="size-3.5" />}
          className="cursor-grab touch-none p-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing max-sm:opacity-60"
          {...attributes}
          {...listeners}
        />
      ) : (
        <span className="w-[22px] shrink-0" />
      )}
                <Checkbox checked={done} onCheckedChange={(v) => void setTaskCompleted(t.id, v)} aria-label={`完成：${t.title}`} />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm", done && "text-muted-foreground line-through")}>{t.title}</p>
                  {subject && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <SubjectDot color={subject.color} />
                      {subject.name}
                    </p>
                  )}
                  {note && <p className="truncate text-xs text-muted-foreground">上次：{note}</p>}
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
}

/** Keep dragging vertical. */
const restrictToParent: Modifier = ({ transform }) => ({ ...transform, x: 0 });
