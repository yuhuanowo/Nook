"use client";

import { Fragment, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarDays, GripVertical, ListChecks, Minus, Plus, Target, Trash2 } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button, Checkbox, EmptyState, IconButton, Input, Popover, PopoverContent, PopoverTrigger, SegmentedSelect, cn, toast } from "@yuhuanowo/yunui";
import { addDays, parseDay } from "@/features/stats/aggregate";
import { SubjectDot, SubjectPicker, useSubjects } from "@/features/tasks/subjects";
import { useTimer } from "@/features/timer/store";
import { createTask, getDb, reorderTask, setTaskCompleted, softDelete, updateTask } from "@/lib/db/local";
import { type Task, studyDay } from "@/lib/db/types";
import { DateField } from "@/lib/DateField";
import { hhmm } from "../copy";
import { useRoomPrefs } from "../store";
import { PanelHeader } from "./PanelHeader";
import { DayPlan } from "@/features/tasks/DayPlan";
import { useNow } from "@/lib/useNow";
import { useTranslations } from "next-intl";
import { IconTile } from "@yuhuanowo/yunui/patterns";

type View = "today" | "later" | "backlog";

type DayT = ReturnType<typeof useTranslations<"room.panels.day">>;
const DAY_KEYS = ["d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const;

/** "Today" · "Tomorrow" · "Friday" · "12/20" for a day key (in the room's language; "今天 / 明天 / 週五 / 12月20日" in Chinese). */
export function dayLabel(dt: DayT, day: string, today: string) {
  if (day === today) return dt("today");
  if (day === addDays(today, 1)) return dt("tomorrow");
  if (day === addDays(today, 2)) return dt("dayAfter");
  if (day === addDays(today, -1)) return dt("yesterday");
  const d = parseDay(day);
  const diff = Math.round((d.getTime() - parseDay(today).getTime()) / 86_400_000);
  if (diff > 0 && diff < 7) return dt("weekday", { w: dt(`week.${DAY_KEYS[d.getDay()]}`) });
  return dt("date", { m: d.getMonth() + 1, d: d.getDate() });
}

/**
 * Tasks: today's list (with anything left over from earlier days on top), the
 * days ahead grouped by date, and an undated 待辦 list. Estimates are in
 * pomodoros; today's footer turns them into "done by".
 */
export function TasksPanel() {
  const tt = useTranslations("room.panels.tasks");
  const dt = useTranslations("room.panels.day");
  const now = useNow(60_000);
  const today = studyDay(now);
  const all = useLiveQuery(() => getDb().tasks.toArray(), []);
  const subjects = useSubjects();
  const minutes = useTimer((s) => s.minutes);
  const linked = useTimer((s) => s.taskId);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const [view, setView] = useState<View>("today");
  // today as a list, or as a timeline (planned blocks beside what was studied)
  const [layout, setLayout] = useState<"list" | "timeline">("list");
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [laterDay, setLaterDay] = useState(() => addDays(studyDay(Date.now()), 1));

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
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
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
    if (view === "later") toast.success(tt("scheduled", { day: dayLabel(dt, laterDay, today) }), v);
  };

  const remove = async (t: Task) => {
    await softDelete("tasks", t.id);
    toast.info(tt("deleted", { title: t.title }), undefined);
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
    today: { title: tt("emptyTodayTitle"), description: tt("emptyTodayHint") },
    later: { title: tt("emptyLaterTitle"), description: tt("emptyLaterHint") },
    backlog: { title: tt("emptyBacklogTitle"), description: tt("emptyBacklogHint") },
  }[view];

  return (
    <div>
      <PanelHeader
        title={tt("title")}
        meta={view === "today" && todayList.length > 0 ? tt("done", { n: todayList.length - todayOpen.length, total: todayList.length }) : undefined}
        tabs={{
          options: [
            { value: "today", label: overdue.length ? tt("todayCount", { n: todayOpen.length + overdue.length }) : tt("tabToday") },
            { value: "later", label: later.length ? tt("laterCount", { n: later.length }) : tt("tabLater") },
            { value: "backlog", label: backlog.length ? tt("backlogCount", { n: backlog.length }) : tt("tabBacklog") },
          ],
          value: view,
          onChange: setView,
        }}
      />

      {view === "today" && (
        <div className="mb-2 flex justify-end">
          <SegmentedSelect
            options={[
              { value: "list", label: tt("plan.list") },
              { value: "timeline", label: tt("plan.timeline") },
            ]}
            value={layout}
            onChange={(v) => setLayout(v as typeof layout)}
          />
        </div>
      )}

      {view === "today" && layout === "timeline" ? (
        <DayPlan today={today} tasks={todayList} />
      ) : (
        <>
          {view === "today" && overdue.length > 0 && (
            <div className="mb-2">
              <div className="flex items-center justify-between px-1 pb-1">
                <p className="text-xs text-muted-foreground">{tt("overdue")}</p>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => overdue.forEach((t) => void updateTask(t.id, { day: today }))}>
                  {tt("moveAllToday")}
                </Button>
              </div>
              <ul className="-mx-1 flex flex-col">{overdue.map((t) => row(t, false))}</ul>
            </div>
          )}

          {all !== undefined && list.length === 0 && !(view === "today" && overdue.length) ? (
            <EmptyState
              icon={
                <IconTile size={36}>
                  <ListChecks />
                </IconTile>
              }
              title={empty.title}
              description={empty.description}
            />
          ) : view === "later" ? (
            // grouped by day
            <ul className="-mx-1 flex max-h-[min(46vh,380px)] flex-col overflow-y-auto">
              {later.map((t, i) => (
                <Fragment key={t.id}>
                  {(i === 0 || later[i - 1].day !== t.day) && <li className="px-1 pt-2 pb-1 text-xs text-muted-foreground first:pt-0">{dayLabel(dt, t.day!, today)}</li>}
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
        </>
      )}

      {view === "later" && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          {tt("schedule")}
          <DateField size="sm" aria-label={tt("dayAria")} value={laterDay} min={addDays(today, 1)} onChange={(d) => d && setLaterDay(d)} className="w-[11rem]" />
          <span>{dayLabel(dt, laterDay, today)}</span>
        </div>
      )}
      <form onSubmit={add} className={cn("flex items-center gap-2", view === "later" ? "mt-2" : "mt-3")}>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={view === "backlog" ? tt("newBacklog") : tt("newTask")}
          aria-label={tt("addTaskLabel")}
          className="min-w-0 flex-1"
        />
        <SubjectPicker value={subjectId} onChange={setSubjectId} />
        {/* a real submit button: with two text fields, Enter only submits when one exists */}
        <Button type="submit" variant="secondary" size="icon" aria-label={tt("addTask")} title={tt("addTask")} disabled={!title.trim()} className="shrink-0">
          <Plus className="size-4" />
        </Button>
      </form>
      {view === "today" && left > 0 && <p className="mt-3 text-xs text-muted-foreground">{tt("pace", { n: left, time: hhmm(now + leftMin * 60_000, hour12) })}</p>}
    </div>
  );
}

/** Move a task to another day (or off the calendar into 待辦). */
function DayMenu({ t, today }: { t: Task; today: string }) {
  const tt = useTranslations("room.panels.tasks");
  const dt = useTranslations("room.panels.day");
  const [open, setOpen] = useState(false);
  const monday = (() => {
    const d = parseDay(today).getDay();
    return addDays(today, (8 - d) % 7 || 7);
  })();
  const move = (day: string | null) => {
    setOpen(false);
    if (day === t.day) return;
    void updateTask(t.id, { day });
    toast.info(day ? tt("movedTo", { title: t.title, day: dayLabel(dt, day, today) }) : tt("movedBacklog", { title: t.title }), undefined);
  };
  const late = !!t.day && t.day < today && !t.completedAt;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton
          label={t.day ? tt("dateLabel", { day: dayLabel(dt, t.day, today) }) : tt("setDate")}
          icon={<CalendarDays className="size-4" />}
          className={cn("p-1.5", late ? "text-[var(--nook-accent)]" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 data-[state=open]:opacity-100")}
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-52 flex-col gap-0.5 p-1.5">
        {(
          [
            [dt("today"), today],
            [dt("tomorrow"), addDays(today, 1)],
            [tt("nextMonday"), monday],
          ] as const
        ).map(([name, day]) => (
          <Button key={name} size="sm" variant="ghost" className="justify-between font-normal" onClick={() => move(day)}>
            {name}
            <span className="text-xs text-muted-foreground tabular-nums">
              {parseDay(day).getMonth() + 1}/{parseDay(day).getDate()}
            </span>
          </Button>
        ))}
        <DateField size="sm" aria-label={tt("pickDate")} placeholder={tt("pickDayPlaceholder")} value={t.day ?? ""} onChange={(d) => d && move(d)} className="my-1" />
        <Button size="sm" variant="ghost" className="justify-start font-normal" onClick={() => move(null)} disabled={!t.day}>
          {tt("noDate")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function TaskRow({
  t,
  today,
  sortable,
  subject,
  note,
  linked: isLinked,
  onRemove: remove,
}: {
  t: Task;
  today: string;
  sortable: boolean;
  subject?: { name: string; color: string };
  note?: string;
  linked: boolean;
  onRemove: (t: Task) => void;
}) {
  const tt = useTranslations("room.panels.tasks");
  const dt = useTranslations("room.panels.day");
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
          label={tt("dragLabel")}
          icon={<GripVertical className="size-3.5" />}
          className="cursor-grab touch-none p-1 [@media(pointer:coarse)]:px-1.5 [@media(pointer:coarse)]:py-2.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 active:cursor-grabbing"
          {...attributes}
          {...listeners}
        />
      ) : (
        <span className="w-[22px] shrink-0" />
      )}
      <Checkbox checked={done} onCheckedChange={(v) => void setTaskCompleted(t.id, v)} aria-label={tt("doneLabel", { title: t.title })} />
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm [@media(hover:none)]:line-clamp-2 [@media(hover:none)]:whitespace-normal", done && "text-muted-foreground line-through")}>{t.title}</p>
        {subject && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <SubjectDot color={subject.color} />
            {subject.name}
          </p>
        )}
        {t.day && t.day < today && !done && <p className="text-xs text-[var(--nook-accent)]">{tt("overdueDay", { day: dayLabel(dt, t.day, today) })}</p>}
        {note && <p className="truncate text-xs text-muted-foreground">{tt("lastNote", { note })}</p>}
      </div>
      {!done && (
        <div className="flex items-center text-xs text-muted-foreground tabular-nums">
          <IconButton
            label={tt("lessPomodoro")}
            icon={<Minus className="size-3" />}
            onClick={() => void updateTask(t.id, { estimate: Math.max(1, t.estimate - 1) })}
            className="p-1 [@media(pointer:coarse)]:p-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          />
          <span title={tt("estimateTitle")}>
            {t.done}/{t.estimate}
          </span>
          <IconButton
            label={tt("morePomodoro")}
            icon={<Plus className="size-3" />}
            onClick={() => void updateTask(t.id, { estimate: Math.min(12, t.estimate + 1) })}
            className="p-1 [@media(pointer:coarse)]:p-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          />
        </div>
      )}
      {!done && <DayMenu t={t} today={today} />}
      {!done && (
        <IconButton
          label={isLinked ? tt("unlink") : tt("focusThis")}
          icon={<Target className="size-4" />}
          onClick={() => useTimer.getState().linkTask(isLinked ? undefined : t.id, t.subjectId ?? undefined)}
          className={cn("p-1.5", isLinked && "text-foreground")}
        />
      )}
      <IconButton
        label={tt("delete")}
        icon={<Trash2 className="size-4" />}
        onClick={() => void remove(t)}
        className="p-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      />
    </li>
  );
}

/** Keep dragging vertical. */
const restrictToParent: Modifier = ({ transform }) => ({ ...transform, x: 0 });
