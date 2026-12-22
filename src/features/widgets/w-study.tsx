"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarClock, ChartNoAxesColumn, Check, Flame, ListTodo, Pin, Plus, Target, X } from "lucide-react";
import { Button, Checkbox, Heatmap, IconButton, Input, Textarea, cn, Pressable } from "@yuhuanowo/yunui";
import { useTimer } from "@/features/timer/store";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useAlarms } from "@/features/alarms/store";
import { newExam } from "@/features/exams";
import { SubjectDot, useSubjects } from "@/features/tasks/subjects";
import { bestStreak } from "@/features/stats/achievements";
import { heatmap, lastNDays, minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { useTodayFocus } from "@/features/stats/today";
import { createTask, getDb, setTaskCompleted } from "@/lib/db/local";
import { studyDay, studyDayStart } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import { Caption, WEEK_KEYS, durationText, type BodyProps, type WT } from "./parts";
import { Bars, Empty, Hero, Meta, Meter, Ring, TINT } from "./kit";

/** the weekday key of a "YYYY-MM-DD" day (its name is in the catalogue) */
const dow = (tt: WT, day: string) => tt(`week.${WEEK_KEYS[new Date(day + "T00:00").getDay()]}`);

/** focus sessions of the last `days` days (not deleted), and today's key */
function useSessions(days: number) {
  const now = useNow(60_000);
  const today = studyDay(now);
  const since = now - days * 86_400_000;
  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [Math.floor(since / 3_600_000)]);
  const live = useMemo(() => (rows ?? []).filter((x) => x.deletedAt == null), [rows]);
  return { rows: live, today, now, ready: rows !== undefined };
}

/* ================= today ================= */

export function TodayBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  const { rows, today, now } = useSessions(90);
  // today's minutes move while a focus runs; the goal is yours (Settings → 統計), not this widget's
  const live = useTodayFocus();
  const rest = useRoomPrefs((s) => s.restDaysPerWeek);
  const d = useMemo(() => {
    const byDay = minutesByDay(rows);
    return { ...todayStats(rows, today), streak: streak(byDay, today, rest), week: lastNDays(byDay, 7, today) };
  }, [rows, today, rest]);
  const goal = live.goal;
  const mins = Math.round(live.minutes);
  const ring = (px: number, stroke: number, big: string) => (
    <Ring value={mins / goal} size={px} stroke={stroke} label={tt("today.ringLabel", { mins, goal })}>
      <Hero className={big}>{mins}</Hero>
      <span className="text-[10px] text-muted-foreground">{tt("today.minutes")}</span>
    </Ring>
  );
  const facts = (
    <ul className="flex flex-col gap-1 text-xs">
      <li className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">{tt("today.pomodoroLabel")}</span>
        <span className="tabular-nums">{tt("today.pomodoroCount", { n: d.pomodoros })}</span>
      </li>
      <li className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">{tt("today.goal")}</span>
        <span className="tabular-nums">{Math.min(100, Math.round((mins / goal) * 100))}%</span>
      </li>
      <li className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground">{tt("today.streakLabel")}</span>
        <span className="flex items-center gap-1 tabular-nums">
          {d.streak > 0 && <Flame className="size-3" style={{ color: TINT }} aria-hidden />}
          {tt("today.days", { n: d.streak })}
        </span>
      </li>
    </ul>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Flame}>{tt("today.title")}</Caption>
        <div className="flex flex-1 items-center justify-center">{ring(84, 9, "text-[24px]")}</div>
        <Meta className="text-center">
          {tt("today.sumPomodoros", { n: d.pomodoros })}
          {d.streak > 1 ? tt("today.sumStreak", { n: d.streak }) : ""}
        </Meta>
      </div>
    );
  if (size === "m")
    return (
      <div className="flex h-full items-center gap-5">
        {ring(112, 11, "text-[30px]")}
        <div className="flex min-w-0 flex-1 flex-col gap-2 self-stretch justify-center">
          <Caption icon={Flame}>{tt("today.captionGoal", { goal: durationText(tt, goal) })}</Caption>
          {facts}
        </div>
      </div>
    );
  // large: the ring and the facts, today's focus as blocks on a day line, and the week
  const start = studyDayStart(today);
  const blocks = rows.filter((s) => s.phase === "focus" && s.endedAt >= start);
  return (
    <div className="flex h-full flex-col gap-3">
      <Caption icon={Flame}>{tt("today.captionGoal", { goal: durationText(tt, goal) })}</Caption>
      <div className="flex items-center gap-5">
        {ring(112, 11, "text-[30px]")}
        <div className="min-w-0 flex-1">{facts}</div>
      </div>
      <div>
        <div className="relative h-5 overflow-hidden rounded-md bg-foreground/10" aria-label={tt("today.blocks", { n: blocks.length })}>
          {blocks.map((s) => (
            <span
              key={s.id}
              className="absolute inset-y-0 rounded-sm"
              style={{ left: `${((s.startedAt - start) / 86_400_000) * 100}%`, width: `${Math.max(0.6, (s.durationMs / 86_400_000) * 100)}%`, background: TINT }}
            />
          ))}
          <span className="absolute inset-y-0 w-px bg-foreground/60" style={{ left: `${((now - start) / 86_400_000) * 100}%` }} aria-hidden />
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground tabular-nums">
          <span>0</span>
          <span>6</span>
          <span>12</span>
          <span>18</span>
          <span>24</span>
        </div>
      </div>
      <Bars className="mt-auto" values={d.week.map((x) => x.minutes)} labels={d.week.map((x) => dow(tt, x.day))} highlight={6} height={44} />
    </div>
  );
}

/* ================= this week ================= */

export function WeekBody({ size, opts }: BodyProps) {
  const tt = useTranslations("widgets");
  const { rows, today } = useSessions(9);
  const week = useMemo(() => lastNDays(minutesByDay(rows), 7, today), [rows, today]);
  const total = Math.round(week.reduce((n, d) => n + d.minutes, 0));
  const studied = week.filter((d) => d.minutes > 0);
  const best = studied.length ? studied.reduce((a, b) => (b.minutes > a.minutes ? b : a)) : null;
  const goal = Number(opts.goal ?? "0") * 60;
  const values = week.map((x) => x.minutes);
  const labels = week.map((x) => dow(tt, x.day));
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={ChartNoAxesColumn}>{tt("thisWeek.title")}</Caption>
        <Hero className="mt-1 text-[22px] whitespace-nowrap">{durationText(tt, total)}</Hero>
        <Bars className="mt-auto" values={values} labels={labels} highlight={6} height={40} />
      </div>
    );
  return (
    <div className="grid h-full grid-cols-[1fr_1.45fr] gap-4">
      <div className="flex min-w-0 flex-col">
        <Caption icon={ChartNoAxesColumn}>{tt("thisWeek.title")}</Caption>
        <Hero className="mt-1 text-[24px] whitespace-nowrap">{durationText(tt, total)}</Hero>
        <Meta className="mt-1.5">{tt("thisWeek.average", { dur: durationText(tt, total / 7) })}</Meta>
        {best && <Meta>{tt("thisWeek.most", { w: dow(tt, best.day), dur: durationText(tt, best.minutes) })}</Meta>}
        {goal > 0 && (
          <div className="mt-auto">
            <Meter value={total / goal} label={tt("thisWeek.goalLabel")} />
            <Meta className="mt-1">{tt("thisWeek.goal", { goal: goal / 60, pct: Math.min(100, Math.round((total / goal) * 100)) })}</Meta>
          </div>
        )}
      </div>
      <Bars values={values} labels={labels} highlight={6} height={78} showValues format={(n) => (n >= 60 ? `${Math.round(n / 6) / 10}h` : `${Math.round(n)}`)} className="self-end" />
    </div>
  );
}

/* ================= streak / heatmap ================= */

/** what the compact Heatmap draws besides the cells: month labels above, and on large the
 *  readout line below ("日 · 10/04：0 分鐘"); and the gap between cells */
const heatHead = (readout: boolean) => (readout ? 42 : 18);
const HEAT_GAP = 3;
/**
 * How many weeks fit a box as square cells: the rows (7 weekdays) set the cell size from the
 * height, at most `max` px; the width then decides the weeks. A fixed count drew rows taller
 * than a medium card (the bottom row was cut) and tiny cells in a large one.
 */
function useHeatWeeks(fallback: number, max: number, readout: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [weeks, setWeeks] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const pitch = Math.min(max + HEAT_GAP, (height - heatHead(readout) + HEAT_GAP) / 7);
      setWeeks(Math.max(4, Math.min(26, Math.floor((width - 16) / pitch))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [max, readout]);
  return { ref, weeks };
}

export function StreakBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  const { ref: heatRef, weeks } = useHeatWeeks(size === "l" ? 14 : 24, size === "l" ? 22 : 16, size === "l");
  // exactly the days drawn (the medium grid used to show 18 weeks of only 100 days loaded)
  const { rows, today } = useSessions(size === "s" ? 120 : weeks * 7 + 7);
  const rest = useRoomPrefs((s) => s.restDaysPerWeek);
  const d = useMemo(() => {
    const byDay = minutesByDay(rows);
    return { byDay, now: streak(byDay, today, rest), best: bestStreak(byDay, rest), active: [...byDay.values()].filter((m) => m > 0).length };
  }, [rows, today, rest]);
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Flame}>{tt("streak.title")}</Caption>
        <div className="mt-auto flex items-end gap-2">
          <Flame className="mb-1 size-8" style={{ color: d.now > 0 ? TINT : "var(--muted-foreground)" }} aria-hidden />
          <Hero className="text-[48px]">{d.now}</Hero>
          <span className="mb-1 text-sm text-muted-foreground">{tt("streak.unit")}</span>
        </div>
        <Meta>
          {tt("streak.longest")} {d.best} {tt("streak.unit")}
        </Meta>
      </div>
    );
  // as many weeks as fit as square cells (measured), then on large the totals
  const grid = heatmap(d.byDay, today, weeks);
  const total = [...d.byDay.entries()].filter(([day]) => day >= grid[0][0].day).reduce((n, [, m]) => n + m, 0);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-between">
        <Caption icon={Flame}>{tt("streak.title")}</Caption>
        <Meta>
          {tt("streak.current")} <b className="text-foreground">{d.now}</b> {tt("streak.unit")} · {tt("streak.longest")} {d.best} {tt("streak.unit")}
        </Meta>
      </div>
      {/* YunUI's compact heatmap: rows are weekdays, columns are weeks; the box it may fill is measured */}
      <div ref={heatRef} className={cn("flex min-h-0 flex-1 items-center", size === "l" ? "mt-3" : "mt-2")}>
        <Heatmap
          density="compact"
          ariaLabel={tt("streak.heatLabel", { weeks, days: d.active })}
          rows={WEEK_KEYS.map((k) => tt(`week.${k}`))}
          // medium is short: print every other weekday (一 三 五) so the labels never collide
          rowLabels={size === "l" ? "all" : "alternate"}
          columns={grid.map((w) => w[0].day.slice(5).replace("-", "/"))}
          data={Array.from({ length: 7 }, (_, r) => grid.map((w) => (w[r].future ? null : Math.round(w[r].minutes))))}
          formatValue={(m) => tt("streak.cellValue", { n: m })}
          unavailableLabel={tt("streak.future")}
          tone="accent"
          // medium has no room for the readout line: each cell's value is its tooltip instead
          readout={size === "l"}
          className="w-full"
        />
      </div>
      {size === "l" && (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            [tt("streak.activeDays"), tt("streak.count", { n: d.active })],
            [tt("streak.total"), durationText(tt, total)],
            [tt("streak.perWeek"), durationText(tt, total / weeks)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-muted px-2 py-2">
              <dt className="text-[11px] text-muted-foreground">{k}</dt>
              <dd className="text-sm font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/* ================= current task ================= */

export function TaskBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  const taskId = useTimer((s) => s.taskId);
  const subjectId = useTimer((s) => s.subjectId);
  const today = studyDay(useNow(60_000));
  const tasks = useLiveQuery(() => getDb().tasks.where("day").equals(today).toArray(), [today]);
  const { byId } = useSubjects();
  const [draft, setDraft] = useState("");
  const all = (tasks ?? []).filter((t) => !t.deletedAt).sort((a, b) => a.order - b.order);
  const cur = all.find((t) => t.id === taskId) ?? null;
  const open = all.filter((t) => !t.completedAt);
  const done = all.length - open.length;
  const pick = () => useRoomUi.getState().openPanel("tasks");

  const pomodoros = cur && Math.max(cur.estimate, cur.done) > 0 && (
    <span className="flex flex-wrap items-center gap-1" aria-label={tt("task.pomodoroLabel", { done: cur.done, total: Math.max(cur.estimate, cur.done) })}>
      {Array.from({ length: Math.min(Math.max(cur.estimate, cur.done), 10) }, (_, i) => (
        <span key={i} className="size-2.5 rounded-full" style={{ background: i < cur.done ? TINT : "color-mix(in srgb, currentColor 20%, transparent)" }} />
      ))}
    </span>
  );
  // a subject alone is enough for a focus (no task): the widget says which
  const subject = !cur && subjectId ? byId.get(subjectId) : undefined;
  const current = subject ? (
    <div className="flex flex-col gap-1">
      <p className={cn("flex items-center gap-2 font-semibold", size === "s" ? "text-[15px]" : "text-lg")}>
        <SubjectDot color={subject.color} />
        <span className="truncate">{subject.name}</span>
      </p>
      <Meta>{tt("task.subjectOnly")}</Meta>
    </div>
  ) : cur ? (
    <div className="flex flex-col gap-2">
      <p
        className={cn("flex items-start gap-2 font-semibold", size === "s" ? "line-clamp-3 text-[15px] leading-snug" : "text-lg leading-snug", cur.completedAt && "text-muted-foreground line-through")}
      >
        <span className="mt-2">
          <SubjectDot color={cur.subjectId ? byId.get(cur.subjectId)?.color : undefined} />
        </span>
        <span className={size === "s" ? "line-clamp-3" : "line-clamp-2"}>{cur.title}</span>
      </p>
      {pomodoros}
    </div>
  ) : null;

  if (size !== "l")
    return (
      <div className="flex h-full flex-col gap-2">
        <Caption icon={Target}>{tt("task.title")}</Caption>
        {subject ? (
          <>
            {current}
            {size === "m" && (
              <div className="nook-widget-ctl mt-auto flex justify-end">
                <Button size="sm" variant="ghost" className="h-8 px-2 text-xs font-normal" onClick={() => useTimer.getState().linkTask(undefined, undefined)}>
                  {tt("task.change")}
                </Button>
              </div>
            )}
          </>
        ) : cur ? (
          <>
            {current}
            <div className="nook-widget-ctl mt-auto flex items-center justify-between">
              {size === "m" && <Meta>{tt("task.todayDone", { done, total: all.length })}</Meta>}
              {size === "m" && (
                <Button size="sm" variant="ghost" className="ml-auto h-8 px-2 text-xs font-normal" onClick={() => useTimer.getState().linkTask(undefined)}>
                  {tt("task.change")}
                </Button>
              )}
              {!cur.completedAt && (
                <Button size="sm" variant="secondary" onClick={() => void setTaskCompleted(cur.id, true)}>
                  <Check className="size-4" />
                  {tt("task.complete")}
                </Button>
              )}
            </div>
          </>
        ) : size === "m" && open.length > 0 ? (
          // pick one right here: the first of today's open tasks
          <ul className="nook-widget-ctl -mx-1 flex min-h-0 flex-col">
            <li className="px-1 pb-0.5 text-xs text-muted-foreground">{tt("task.pickPrompt")}</li>
            {open.slice(0, 2).map((t) => (
              <li key={t.id}>
                <Button size="sm" variant="ghost" className="h-8 w-full justify-start gap-2 px-1 font-normal" onClick={() => useTimer.getState().linkTask(t.id, t.subjectId ?? undefined)}>
                  <SubjectDot color={t.subjectId ? byId.get(t.subjectId)?.color : undefined} />
                  <span className="truncate">{t.title}</span>
                </Button>
              </li>
            ))}
            {open.length > 2 && (
              <li>
                <Button size="sm" variant="ghost" className="h-7 px-1 text-xs font-normal text-muted-foreground" onClick={pick}>
                  {tt("task.more", { n: open.length - 2 })}
                </Button>
              </li>
            )}
          </ul>
        ) : (
          <Empty
            icon={Target}
            compact={size === "s"}
            action={
              <Button size="sm" variant="secondary" onClick={pick}>
                <ListTodo className="size-4" />
                {tt("task.pick")}
              </Button>
            }
          >
            {size === "s" ? tt("task.emptyS") : open.length ? tt("task.emptyOpen", { n: open.length }) : tt("task.emptyNone")}
          </Empty>
        )}
      </div>
    );
  // large: the current one, today's list to tick off or pick from, and a line to add one
  return (
    <div className="flex h-full flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <Caption icon={Target}>{tt("task.title")}</Caption>
        <Meta>{tt("task.doneCount", { done, total: all.length })}</Meta>
      </div>
      {current ?? <p className="text-sm text-muted-foreground">{tt("task.pickBelow")}</p>}
      <Meter value={all.length ? done / all.length : 0} label={tt("task.progress")} />
      <ul className="nook-widget-ctl -mx-1 flex min-h-0 flex-1 flex-col overflow-hidden">
        {open.slice(0, 5).map((t) => (
          <li key={t.id} className="flex items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-foreground/5">
            <Checkbox aria-label={tt("task.completeNamed", { title: t.title })} checked={false} onCheckedChange={() => void setTaskCompleted(t.id, true)} />
            <Button
              size="sm"
              variant="ghost"
              className={cn("h-7 min-w-0 flex-1 justify-start truncate px-1.5 font-normal hover:bg-transparent", t.id === taskId && "font-semibold")}
              onClick={() => useTimer.getState().linkTask(t.id, t.subjectId ?? undefined)}
            >
              {t.title}
            </Button>
          </li>
        ))}
        {open.length === 0 && <li className="px-1 py-1 text-sm text-muted-foreground">{tt("task.allDone")}</li>}
      </ul>
      <form
        className="nook-widget-ctl flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          const t = draft.trim();
          if (!t) return;
          void createTask({ title: t, day: today });
          setDraft("");
        }}
      >
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tt("task.addPlaceholder")} aria-label={tt("task.addLabel")} className="h-8 text-sm" />
        <IconButton type="submit" label={tt("task.add")} icon={<Plus />} disabled={!draft.trim()} className="size-8 shrink-0" />
      </form>
    </div>
  );
}

/* ================= exams ================= */

export function ExamBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  const format = useFormatter();
  const now = useNow(60_000);
  const rows = useLiveQuery(() => getDb().exams.toArray(), []);
  const next = (rows ?? []).filter((e) => e.deletedAt == null && e.at > now).sort((a, b) => a.at - b.at);
  const days = (at: number) => Math.max(0, Math.ceil((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000));
  const when = (at: number) => format.dateTime(new Date(at), { month: "numeric", day: "numeric", weekday: "short" });
  // straight to a new exam (it used to open the tasks panel and leave the rest to you)
  const add = newExam;
  if (!next.length)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={CalendarClock}>{tt("exam.title")}</Caption>
        <Empty
          icon={CalendarClock}
          compact={size === "s"}
          action={
            <Button size="sm" variant="secondary" onClick={add}>
              <Plus className="size-4" />
              {tt("exam.add")}
            </Button>
          }
        >
          {size === "s" ? tt("exam.none") : tt("exam.noneHint")}
        </Empty>
      </div>
    );
  const e = next[0];
  const n = days(e.at);
  const big = (
    <div className="flex items-end gap-1.5">
      <Hero className={size === "s" ? "text-[56px]" : "text-[64px]"} style={{ color: n <= 3 ? TINT : undefined }}>
        {n === 0 ? tt("exam.todayBig") : n}
      </Hero>
      <span className="mb-1.5 text-sm text-muted-foreground">{n === 0 ? tt("exam.todayUnit") : tt("exam.unit")}</span>
    </div>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={CalendarClock}>{tt("exam.title")}</Caption>
        <div className="mt-auto">
          {big}
          <p className="mt-1 truncate text-sm font-medium">{e.name}</p>
          <Meta>{when(e.at)}</Meta>
        </div>
      </div>
    );
  return (
    <div className="grid h-full grid-cols-[auto_1fr] gap-5">
      <div className="flex flex-col">
        <Caption icon={CalendarClock}>{tt("exam.title")}</Caption>
        <div className="mt-auto">{big}</div>
      </div>
      <div className="flex min-w-0 flex-col justify-end gap-2">
        <div>
          <p className="truncate text-base font-semibold">{e.name}</p>
          <Meta>
            {when(e.at)} {new Date(e.at).toTimeString().slice(0, 5)}
          </Meta>
        </div>
        {next.slice(1, 3).map((x) => (
          <p key={x.id} className="flex items-baseline gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-foreground/85">{x.name}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{tt("exam.days", { n: days(x.at) })}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

/* ================= sticky notes ================= */

export function NotesBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  const pins = useAlarms((s) => s.pins);
  const add = useAlarms((s) => s.addPin);
  const remove = useAlarms((s) => s.removePin);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const muted = "text-muted-foreground";
  const save = () => {
    if (editing) useAlarms.getState().editPin(editing.id, editing.text);
    setEditing(null);
  };
  // a note is edited in place: click it, type, Enter (or click away) saves, Esc cancels, empty removes
  const text = (p: { id: string; text: string }, cls: string) =>
    editing?.id === p.id ? (
      <Textarea
        autoFocus
        value={editing.text}
        maxLength={140}
        aria-label={tt("notes.editLabel")}
        onChange={(e) => setEditing({ id: p.id, text: e.target.value })}
        onBlur={save}
        onKeyDown={(e) => {
          // an input method's key (Enter picks the candidate): Safari reports it only as 229
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            save();
          }
          if (e.key === "Escape") setEditing(null);
        }}
        className={cn("nook-widget-ctl min-h-0 flex-1 resize-none px-1.5 py-1", cls)}
      />
    ) : (
      <Pressable title={tt("notes.clickToEdit")} className={cn("min-w-0 flex-1 cursor-text text-left break-words", cls)} onClick={() => setEditing({ id: p.id, text: p.text })}>
        {p.text}
      </Pressable>
    );
  const shown = pins.slice(0, size === "s" ? 1 : size === "m" ? 3 : 5);
  return (
    <div className="flex h-full flex-col gap-2">
      <p className={cn("flex items-center gap-1.5 text-xs font-medium", muted)}>
        <Pin className="size-3.5" aria-hidden />
        {tt("notes.title")}
      </p>
      {pins.length === 0 && size === "s" ? (
        <form
          className="nook-widget-ctl nook-empty my-auto"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            add(draft);
            setDraft("");
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tt("notes.placeholder")} aria-label={tt("notes.add")} maxLength={80} className="h-8 text-sm" />
        </form>
      ) : size === "s" ? (
        <div className="flex min-h-0 flex-1">{text(shown[0], "line-clamp-4 text-[17px] leading-snug font-semibold")}</div>
      ) : (
        <ul className="flex min-h-0 flex-col gap-1.5 overflow-hidden">
          {shown.map((p) => (
            <li key={p.id} className="group/pin flex items-start gap-2 text-[15px] leading-snug">
              <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", "bg-muted-foreground")} aria-hidden />
              {text(p, "")}
              <IconButton
                label={tt("notes.remove", { text: p.text })}
                icon={<X />}
                onClick={() => remove(p.id)}
                className={cn("nook-widget-ctl -my-1 size-6 opacity-0 group-hover/pin:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 [&_svg]:size-3.5")}
              />
            </li>
          ))}
          {pins.length === 0 && <li className={cn("text-sm", muted)}>{tt("notes.empty")}</li>}
        </ul>
      )}
      {size !== "s" && pins.length < 5 && (
        <form
          className="nook-widget-ctl mt-auto flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            add(draft);
            setDraft("");
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tt("notes.placeholderShort")} aria-label={tt("notes.add")} maxLength={80} className={cn("h-8 text-sm")} />
          <IconButton type="submit" label={tt("notes.paste")} icon={<Plus />} disabled={!draft.trim()} className={cn("size-8 shrink-0")} />
        </form>
      )}
    </div>
  );
}
