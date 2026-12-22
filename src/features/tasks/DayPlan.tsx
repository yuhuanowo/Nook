"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useTranslations } from "next-intl";
import { Button, Input, Pressable, cn } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { useTimer } from "@/features/timer/store";
import { fmtMinutes } from "@/features/stats/aggregate";
import { getDb, updateTask } from "@/lib/db/local";
import { studyDayStart, type Task } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import { SubjectDot, useSubjects } from "./subjects";
import { actualBlocks, minuteToHHMM, plannedBlocks, visibleHours, type Block } from "./plan";

const PX = 0.8; // per minute: an hour is 48 px

/**
 * Today as a timeline (YPT's planner): the tasks given a time, each as long as its estimate, beside what was really
 * studied (the day's focus records, in their subject's colour), with a line at now. A task without a time is listed
 * under it to be given one; a block clicked can be moved or taken off.
 */
export function DayPlan({ today, tasks }: { today: string; tasks: Task[] }) {
  const tt = useTranslations("room.panels.tasks.plan");
  const startHour = useRoomPrefs((s) => s.dayStartHour);
  const focusMin = useTimer((s) => s.minutes.focus);
  const { byId } = useSubjects();
  const now = useNow(60_000);
  const dayStart = studyDayStart(today);
  const sessions = useLiveQuery(
    () =>
      getDb()
        .sessions.where("startedAt")
        .between(dayStart - 86_400_000, dayStart + 86_400_000)
        .toArray(),
    [dayStart],
  );
  const planned = useMemo(() => plannedBlocks(tasks, startHour, focusMin), [tasks, startHour, focusMin]);
  const actual = useMemo(() => actualBlocks(sessions ?? [], today), [sessions, today]);
  const nowMin = (now - dayStart) / 60_000;
  const range = visibleHours([...planned, ...actual], startHour, nowMin >= 0 && nowMin <= 1440 ? nowMin : undefined);
  const hours = Array.from({ length: (range.to - range.from) / 60 }, (_, i) => range.from + i * 60);
  const y = (m: number) => (m - range.from) * PX;
  const [picked, setPicked] = useState<string | null>(null);
  const [time, setTime] = useState("09:00");
  const scroller = useRef<HTMLDivElement>(null);

  // open at now (or the first block), not at the top of the morning
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const target = nowMin >= range.from && nowMin <= range.to ? nowMin : (planned[0]?.from ?? range.from);
    el.scrollTop = Math.max(0, y(target) - 96);
    // once, when the timeline appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unscheduled = tasks.filter((t) => !t.planAt && !t.completedAt);
  const plannedMin = planned.reduce((n, b) => n + (b.to - b.from), 0);
  const actualMin = actual.reduce((n, b) => n + (b.to - b.from), 0);
  const pickedTask = tasks.find((t) => t.id === picked);
  // a subject's own colour; none: the theme's foreground, by class (its variable isn't a whole colour to mix)
  const subjectColor = (id: string | null) => (id ? byId.get(id)?.color : undefined);

  const block = (b: Block, kind: "plan" | "actual") => {
    const label = `${kind === "plan" ? b.title : (byId.get(b.subjectId ?? "")?.name ?? tt("noSubject"))} ${minuteToHHMM(Math.round(b.from), startHour)}–${minuteToHHMM(Math.round(b.to), startHour)}`;
    const c = subjectColor(b.subjectId);
    const style = {
      top: y(b.from),
      height: Math.max(14, (b.to - b.from) * PX - 2),
      ...(c ? { borderLeftColor: c, background: `color-mix(in oklab, ${c} ${kind === "plan" ? 26 : 55}%, transparent)` } : {}),
    };
    const tone = c ? "" : kind === "plan" ? "border-foreground/50 bg-foreground/12" : "border-foreground/70 bg-foreground/30";
    return kind === "plan" ? (
      <Pressable
        key={b.id}
        aria-label={tt("planned", { what: label })}
        onClick={() => {
          setPicked(b.id);
          setTime(minuteToHHMM(b.from, startHour));
        }}
        className={cn(
          "absolute inset-x-1 overflow-hidden rounded-[4px] border-l-[3px] px-1.5 py-0.5 text-left text-[11px] leading-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
          tone,
        )}
        style={style}
      >
        <span className={b.done ? "text-muted-foreground line-through" : ""}>{b.title}</span>
      </Pressable>
    ) : (
      <div key={b.id} role="img" aria-label={tt("studied", { what: label })} title={label} className={cn("absolute inset-x-1 rounded-[4px] border-l-[3px]", tone)} style={style} />
    );
  };

  return (
    <div>
      <p className="mb-2 px-1 text-xs text-muted-foreground">{tt("summary", { planned: fmtMinutes(plannedMin), actual: fmtMinutes(actualMin) })}</p>
      <div className="grid grid-cols-[2.5rem_1fr_1fr] px-1 pb-1 text-[11px] text-muted-foreground">
        <span />
        <span className="pl-1">{tt("planCol")}</span>
        <span className="pl-1">{tt("actualCol")}</span>
      </div>
      <div ref={scroller} className="max-h-[min(40vh,320px)] overflow-y-auto rounded-xl border border-border" aria-label={tt("aria")} role="group">
        <div className="relative grid grid-cols-[2.5rem_1fr_1fr]" style={{ height: (range.to - range.from) * PX }}>
          {hours.map((h) => (
            <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-border/60" style={{ top: y(h) }}>
              <span className="absolute -top-2 left-1 bg-background px-0.5 text-[10px] text-muted-foreground tabular-nums">{minuteToHHMM(h, startHour)}</span>
            </div>
          ))}
          <div />
          <div className="relative">{planned.map((b) => block(b, "plan"))}</div>
          <div className="relative border-l border-border/60">{actual.map((b) => block(b, "actual"))}</div>
          {nowMin >= range.from && nowMin <= range.to && <div aria-hidden className="pointer-events-none absolute right-0 left-10 h-px bg-(--danger-solid-strong)" style={{ top: y(nowMin) }} />}
        </div>
      </div>

      {pickedTask && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-foreground/5 p-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void updateTask(pickedTask.id, { planAt: time });
            setPicked(null);
          }}
        >
          <span className="min-w-0 flex-1 truncate">{pickedTask.title}</span>
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={tt("timeFor", { title: pickedTask.title })} className="w-28 tabular-nums" required />
          <Button type="submit" size="sm">
            {tt("move")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              void updateTask(pickedTask.id, { planAt: null });
              setPicked(null);
            }}
          >
            {tt("unplan")}
          </Button>
        </form>
      )}

      {unscheduled.length > 0 && (
        <div className="mt-3">
          <p className="px-1 pb-1 text-xs text-muted-foreground">{tt("unscheduled")}</p>
          <ul className="flex flex-col gap-1">
            {unscheduled.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-1 text-sm">
                <SubjectDot color={subjectColor(t.subjectId)} />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <Input type="time" aria-label={tt("timeFor", { title: t.title })} className="w-28 tabular-nums" onChange={(e) => e.target.value && void updateTask(t.id, { planAt: e.target.value })} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
