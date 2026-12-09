"use client";

import { Fragment, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarDays, GripVertical, ListChecks, Minus, Plus, Target, Trash2 } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button, Checkbox, EmptyState, IconButton, Input, Popover, PopoverContent, PopoverTrigger, cn, toast } from "@yuhuanowo/yunui";
import { addDays, parseDay } from "@/features/stats/aggregate";
import { SubjectDot, SubjectPicker, useSubjects } from "@/features/tasks/subjects";
import { useTimer } from "@/features/timer/store";
import { createTask, getDb, reorderTask, setTaskCompleted, softDelete, updateTask } from "@/lib/db/local";
import { dayKey, type Task } from "@/lib/db/types";
import { hhmm } from "../copy";
import { useRoomPrefs } from "../store";
import { PanelHeader } from "./PanelHeader";
import { useNow } from "@/lib/useNow";
import { ExamCountdown } from "@/features/exams";

type View = "today" | "later" | "backlog";

/** "今天 / 明天 / 後天 / 週五 / 12月20日" for a day key. */
export function dayLabel(day: string, today: string) {
  if (day === today) return "今天";
  if (day === addDays(today, 1)) return "明天";
  if (day === addDays(today, 2)) return "後天";
  if (day === addDays(today, -1)) return "昨天";
  const d = parseDay(day);
  const diff = Math.round((d.getTime() - parseDay(today).getTime()) / 86_400_000);
  if (diff > 0 && diff < 7) return `週${"日一二三四五六"[d.getDay()]}`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/**
 * Tasks: today's list (with anything left over from earlier days on top), the
 * days ahead grouped by date, and an undated 待辦 list. Estimates are in
 * pomodoros; today's footer turns them into "done by".
 */
export function TasksPanel() {
  const now = useNow(60_000);
  const today = dayKey(now);
  const all = useLiveQuery(() => getDb().tasks.toArray(), []);
  const subjects = useSubjects();
  const minutes = useTimer((s) => s.minutes);
  const linked = useTimer((s) => s.taskId);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const [view, setView] = useState<View>("today");
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [laterDay, setLaterDay] = useState(() => addDays(dayKey(Date.now()), 1));

  const live = useMemo(() => (all ?? []).filter((t) => t.deletedAt == null), [all]);
  const byOrder = (a: Task, b: Task) => Number(!!a.completedAt) - Number(!!b.completedAt) || a.order - b.order;
  const todayList = useMemo(() => live.filter((t) => t.day === today).sort(byOrder), [live, today]);
  const overdue = useMemo(() => live.filter((t) => t.day && t.day < today && !t.completedAt).sort((a, b) => a.day!.localeCompare(b.day!) || a.order - b.order), [live, today]);
  const later = useMemo(() => live.filter((t) => t.day && t.day > today && !t.completedAt).sort((a, b) => a.day!.localeCompare(b.day!) || a.order - b.order), [live, today]);
  const backlog = useMemo(() => live.filter((t) => !t.day && !t.completedAt).sort((a, b) => a.order - b.order), [live]);
  const list = view === "today" ? todayList : view === "later" ? later : backlog;

  // the latest thing written after a focus on each task
  const notes = useLiveQuery(async () => {
    const ids = list.map((t) => t.id);
    if (!ids.length) return new Map<string, string>();
    const ss = await getDb().sessions.where("taskId").anyOf(ids).toArray();
    const m = new Map<string, { note: string; at: number }>();
    for (const x of ss) if (x.note && !x.deletedAt && (m.get(x.taskId!)?.at ?? 0) < x.endedAt) m.set(x.taskId!, { note: x.note, at: x.endedAt });
    return new Map([...m].map(([k, v]) => [k, v.note]));
  }, [list]);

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
  const todayOpen = todayList.filter((t) => !t.completedAt);
  const left = todayOpen.reduce((n, t) => n + Math.max(0, t.estimate - t.done), 0);
  const leftMin = left * (minutes.focus + minutes.short);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = title.trim();
    if (!v) return;
    setTitle("");
    const day = view === "today" ? today : view === "later" ? laterDay : null;
    await createTask({ title: v, day, subjectId });
    if (view === "later") toast.success(`排在${dayLabel(laterDay, today)}`, v);
  };

  const remove = async (t: Task) => {
    await softDelete("tasks", t.id);
    toast.info(`已刪除「${t.title}」`, undefined);
  };
  const row = (t: Task, sortable: boolean) => (
    <TaskRow
      key={t.id}
      t={t}
      today={today}
      sortable={sortable && !t.completedAt}
      subject={t.subjectId ? subjects.byId.get(t.subjectId) : undefined}
      note={notes?.get(t.id)}
      linked={linked === t.id}
      onRemove={remove}
    />
  );

  const empty = {
    today: { title: "今天還沒有任務", description: "寫下第一件要讀的，按 Enter 加入。" },
    later: { title: "之後還沒排任何事", description: "選好日期，寫下要讀的；任務的日期按鈕也能改到之後。" },
    backlog: { title: "待辦是空的", description: "還沒決定哪天做的放這裡，想做時再排進今天。" },
  }[view];

  return (
    <div>
      <PanelHeader
        title="任務"
        meta={view === "today" && todayList.length > 0 ? `${todayList.length - todayOpen.length} / ${todayList.length} 完成` : undefined}
        tabs={{
          options: [
            { value: "today", label: overdue.length ? `今天 · ${todayOpen.length + overdue.length}` : "今天" },
            { value: "later", label: later.length ? `之後 · ${later.length}` : "之後" },
            { value: "backlog", label: backlog.length ? `待辦 · ${backlog.length}` : "待辦" },
          ],
          value: view,
          onChange: setView,
        }}
      />

      {view === "today" && overdue.length > 0 && (
        <div className="mb-2">
          <div className="flex items-center justify-between px-1 pb-1">
            <p className="text-xs text-muted-foreground">之前沒做完的</p>
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => overdue.forEach((t) => void updateTask(t.id, { day: today }))}>
              全部移到今天
            </Button>
          </div>
          <ul className="-mx-1 flex flex-col">{overdue.map((t) => row(t, false))}</ul>
        </div>
      )}

      {all !== undefined && list.length === 0 && !(view === "today" && overdue.length) ? (
        <EmptyState icon={<ListChecks className="size-5" />} title={empty.title} description={empty.description} />
      ) : view === "later" ? (
        // grouped by day
        <ul className="-mx-1 flex max-h-[min(46vh,380px)] flex-col overflow-y-auto">
          {later.map((t, i) => (
            <Fragment key={t.id}>
              {(i === 0 || later[i - 1].day !== t.day) && <li className="px-1 pt-2 pb-1 text-xs text-muted-foreground first:pt-0">{dayLabel(t.day!, today)}</li>}
              {row(t, false)}
            </Fragment>
          ))}
        </ul>
      ) : (
        list.length > 0 && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToParent]} onDragEnd={onDragEnd}>
            <SortableContext items={openIds} strategy={verticalListSortingStrategy}>
              <ul className="-mx-1 flex max-h-[min(46vh,380px)] flex-col overflow-y-auto">{list.map((t) => row(t, true))}</ul>
            </SortableContext>
          </DndContext>
        )
      )}

      {view === "later" && (
        <label className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          排在
          <Input type="date" aria-label="哪一天" value={laterDay} min={addDays(today, 1)} onChange={(e) => e.target.value && setLaterDay(e.target.value)} className="h-8 w-[9.5rem]" />
          <span>{dayLabel(laterDay, today)}</span>
        </label>
      )}
      <form onSubmit={add} className={cn("flex items-center gap-2", view === "later" ? "mt-2" : "mt-3")}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={view === "backlog" ? "新增待辦…" : "新增任務…"} aria-label="新增任務" className="min-w-0 flex-1" />
        <SubjectPicker value={subjectId} onChange={setSubjectId} />
        {/* a real submit button: with two text fields, Enter only submits when one exists */}
        <IconButton type="submit" label="加入任務" icon={<Plus className="size-4" />} disabled={!title.trim()} className="shrink-0" />
      </form>
      <div className="mt-3 -ml-1 sm:hidden">
        <ExamCountdown />
      </div>
      {view === "today" && left > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          還有 {left} 個番茄，照這個步調 <span className="text-foreground">{hhmm(now + leftMin * 60_000, hour12)}</span> 左右讀完
        </p>
      )}
    </div>
  );
}

/** Move a task to another day (or off the calendar into 待辦). */
function DayMenu({ t, today }: { t: Task; today: string }) {
  const [open, setOpen] = useState(false);
  const monday = (() => {
    const d = parseDay(today).getDay();
    return addDays(today, ((8 - d) % 7) || 7);
  })();
  const move = (day: string | null) => {
    setOpen(false);
    if (day === t.day) return;
    void updateTask(t.id, { day });
    toast.info(day ? `「${t.title}」移到${dayLabel(day, today)}` : `「${t.title}」移到待辦`, undefined);
  };
  const late = !!t.day && t.day < today && !t.completedAt;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton
          label={t.day ? `日期：${dayLabel(t.day, today)}（更改）` : "排日期"}
          icon={<CalendarDays className="size-4" />}
          className={cn("p-1.5", late ? "text-[var(--nook-accent)]" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 max-sm:opacity-100")}
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-52 flex-col gap-0.5 p-1.5">
        {(
          [
            ["今天", today],
            ["明天", addDays(today, 1)],
            ["下週一", monday],
          ] as const
        ).map(([name, day]) => (
          <Button key={name} size="sm" variant="ghost" className="justify-between font-normal" onClick={() => move(day)}>
            {name}
            <span className="text-xs text-muted-foreground tabular-nums">
              {parseDay(day).getMonth() + 1}/{parseDay(day).getDate()}
            </span>
          </Button>
        ))}
        <Input type="date" aria-label="選日期" defaultValue={t.day ?? ""} onChange={(e) => e.target.value && move(e.target.value)} className="my-1 h-8" />
        <Button size="sm" variant="ghost" className="justify-start font-normal" onClick={() => move(null)} disabled={!t.day}>
          不排日期（移到待辦）
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function TaskRow({ t, today, sortable, subject, note, linked: isLinked, onRemove: remove }: { t: Task; today: string; sortable: boolean; subject?: { name: string; color: string }; note?: string; linked: boolean; onRemove: (t: Task) => void }) {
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
                  {t.day && t.day < today && !done && <p className="text-xs text-[var(--nook-accent)]">{dayLabel(t.day, today)}的</p>}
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
                {!done && <DayMenu t={t} today={today} />}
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
