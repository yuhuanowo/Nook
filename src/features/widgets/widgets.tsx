"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  AlarmClock,
  CalendarClock,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  Clock3,
  CloudSun,
  Flame,
  ListTodo,
  Music2,
  Pause,
  Pin,
  Play,
  Quote,
  RotateCcw,
  SkipForward,
  Target,
  Timer,
  Users,
  Waves,
} from "lucide-react";
import { Button, Checkbox, IconButton, Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { formatMs, useRemainingMs, useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { PHASE_LABEL, formatClock, hhmm } from "@/features/room/copy";
import { dateText, useClockFont } from "@/features/room/clock/BigClock";
import { useRoomPrefs, useRoomUi, type Panel, type SettingsTab } from "@/features/room/store";
import { useAlarms } from "@/features/alarms/store";
import { formatCountdown } from "@/features/exams";
import { SubjectDot, useSubjects } from "@/features/tasks/subjects";
import { fmtMinutes, lastNDays, minutesByDay, streak, todayStats } from "@/features/stats/aggregate";
import { getDb, setTaskCompleted } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import type { SizeKey } from "./store";
import { Caption, ON_OFF, type BodyProps, type WidgetDef } from "./parts";
import { AlarmBody, CalendarBody, CountdownBody, MusicBody, QuoteBody, SoundsBody, TogetherBody, WeatherBody, WeekBody } from "./widgets-more";
export { SIZES, sizeOf, optOf, CATEGORIES, type WidgetDef, type WidgetOption, type WidgetCategory } from "./parts";

/* ---------------- time / timer ---------------- */

function useClockState(seconds = false) {
  const now = useNow();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();
  const showTimer = status !== "idle";
  const { time, ampm } = formatClock(new Date(now), hour12);
  return {
    now,
    status,
    phase,
    remaining,
    hour12,
    showTimer,
    big: showTimer ? formatMs(remaining) : seconds ? `${time}:${String(new Date(now).getSeconds()).padStart(2, "0")}` : time,
    ampm: showTimer ? "" : ampm,
    caption: showTimer ? (status === "paused" ? `${PHASE_LABEL[phase]}暫停中` : `${PHASE_LABEL[phase]}中`) : phase === "focus" ? "現在" : `接下來${PHASE_LABEL[phase]}`,
    // the button says exactly what pressing it does (after a focus it starts the break, not a focus)
    label: status === "running" ? "暫停" : `${status === "paused" ? "繼續" : "開始"}${PHASE_LABEL[phase]}`,
  };
}

function ClockBody({ size, opts }: BodyProps) {
  const c = useClockState(opts.seconds === "on");
  const showDate = opts.date !== "off";
  const font = useClockFont();
  const digits = (cls: string) => (
    <p className={cn("leading-none font-semibold tabular-nums", font, cls)} suppressHydrationWarning>
      {c.big}
      {c.ampm && <span className="ml-1 text-[.35em]">{c.ampm}</span>}
    </p>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Clock3}>{c.caption}</Caption>
        <div className="flex flex-1 items-center">{digits(opts.seconds === "on" ? "text-[26px]" : "text-[40px]")}</div>
        <IconButton label={c.label} icon={c.status === "running" ? <Pause /> : <Play />} onClick={() => timer.toggle()} className="nook-widget-ctl -mb-1 -ml-1.5 self-start" />
      </div>
    );
  const controls = (
    <Toolbar label="計時" className="nook-widget-ctl">
      {c.showTimer && <ToolbarItem label="重設" icon={<RotateCcw />} onClick={timer.reset} />}
      <ToolbarItem label={c.label} icon={c.status === "running" ? <Pause /> : <Play />} showLabel emphasis onClick={() => timer.toggle()} />
      {c.showTimer && <ToolbarItem label="跳過這段" icon={<SkipForward />} onClick={timer.skip} />}
    </Toolbar>
  );
  if (size === "m")
    // iOS medium: the time on the left, the controls stacked on the right
    return (
      <div className="flex h-full items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col justify-center gap-1.5">
          <Caption icon={Clock3}>{c.caption}</Caption>
          {digits(opts.seconds === "on" ? "text-[40px]" : "text-[52px]")}
          {(c.showTimer || showDate) && (
            <p className="truncate text-xs text-muted-foreground" suppressHydrationWarning>
              {c.showTimer ? `${hhmm(c.now + c.remaining, c.hour12)} ${c.phase === "focus" ? "結束" : "回到書桌"}` : dateText(new Date(c.now))}
            </p>
          )}
        </div>
        <Toolbar label="計時" orientation="vertical" className="nook-widget-ctl shrink-0">
          {c.showTimer && <ToolbarItem label="重設" icon={<RotateCcw />} onClick={timer.reset} />}
          <ToolbarItem label={c.label} icon={c.status === "running" ? <Pause /> : <Play />} emphasis onClick={() => timer.toggle()} />
          {c.showTimer && <ToolbarItem label="跳過這段" icon={<SkipForward />} onClick={timer.skip} />}
        </Toolbar>
      </div>
    );
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <Caption>{c.caption}</Caption>
      {digits(opts.seconds === "on" ? "text-[56px]" : "text-[76px]")}
      {showDate && (
        <p className="text-sm text-muted-foreground" suppressHydrationWarning>
          {dateText(new Date(c.now))}
        </p>
      )}
      <div className="mt-2">{controls}</div>
    </div>
  );
}

/* ---------------- today ---------------- */

function useToday() {
  const now = useNow(60_000);
  const today = dayKey(now);
  const since = now - 60 * 86_400_000;
  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [Math.floor(since / 3_600_000)]);
  return useMemo(() => {
    const s = (rows ?? []).filter((x) => x.deletedAt == null);
    const byDay = minutesByDay(s);
    return {
      ...todayStats(s, today),
      streak: streak(byDay, today),
      week: lastNDays(byDay, 7, today),
    };
  }, [rows, today]);
}

function TodayBody({ size, opts }: BodyProps) {
  const d = useToday();
  const goal = Number(opts.goal ?? "0");
  const headline = (
    <p className={cn("mt-1 leading-tight font-semibold whitespace-nowrap tabular-nums", size === "s" ? "text-xl" : "text-2xl")}>{d.minutes > 0 ? fmtMinutes(Math.round(d.minutes)) : "還沒開始"}</p>
  );
  const facts = (
    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
      {goal > 0 && (
        <div className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-muted-foreground/25" role="progressbar" aria-valuenow={Math.round(d.minutes)} aria-valuemax={goal} aria-label="每日目標">
          <div className="h-full rounded-full bg-[var(--nook-accent)]" style={{ width: `${Math.min(100, (d.minutes / goal) * 100)}%` }} />
        </div>
      )}
      <span className="tabular-nums">{d.pomodoros} 顆番茄</span>
      {d.streak > 0 && (
        <span className="flex items-center gap-1 tabular-nums">
          <Flame className="size-3.5 text-[var(--nook-accent)]" aria-hidden />
          連續 {d.streak} 天
        </span>
      )}
    </div>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Flame}>今天</Caption>
        {headline}
        <div className="mt-auto">{facts}</div>
      </div>
    );
  const max = Math.max(30, ...d.week.map((x) => x.minutes));
  return (
    <div className="grid h-full grid-cols-[1fr_1.2fr] gap-4">
      <div className="flex flex-col">
        <Caption icon={Flame}>今天</Caption>
        {headline}
        <div className="mt-auto">{facts}</div>
      </div>
      <div className="flex flex-col">
        <Caption>這 7 天</Caption>
        <div className="mt-2 flex flex-1 items-end gap-1.5" aria-label={d.week.map((x) => `${x.day} ${Math.round(x.minutes)} 分鐘`).join("，")}>
          {d.week.map((x, i) => (
            <span key={x.day} className="flex flex-1 flex-col items-center gap-1">
              <span className={cn("w-full rounded-full", i === 6 ? "bg-[var(--nook-accent)]" : "bg-muted-foreground/35")} style={{ height: `${Math.max(4, (x.minutes / max) * 64)}px` }} />
              <span className="text-[10px] text-muted-foreground">{"日一二三四五六"[new Date(x.day + "T00:00").getDay()]}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------- current task ---------------- */

function TaskBody({ size }: BodyProps) {
  const taskId = useTimer((s) => s.taskId);
  const [today] = useState(() => dayKey(Date.now()));
  const tasks = useLiveQuery(() => getDb().tasks.where("day").equals(today).toArray(), [today]);
  const { byId } = useSubjects();
  const all = (tasks ?? []).filter((t) => !t.deletedAt).sort((a, b) => a.order - b.order);
  const cur = all.find((t) => t.id === taskId) ?? null;
  const open = all.filter((t) => !t.completedAt);

  const current = cur ? (
    <div className="flex flex-col gap-1.5">
      <p className={cn("flex items-center gap-2 text-base font-medium", cur.completedAt && "text-muted-foreground line-through")}>
        <SubjectDot color={cur.subjectId ? byId.get(cur.subjectId)?.color : undefined} />
        <span className="truncate">{cur.title}</span>
      </p>
      {Math.max(cur.estimate, cur.done) > 0 && (
        <p className="flex items-center gap-1" aria-label={`完成 ${cur.done} / ${Math.max(cur.estimate, cur.done)} 顆番茄`}>
          {Array.from({ length: Math.min(Math.max(cur.estimate, cur.done), 12) }, (_, i) => (
            <span key={i} className={cn("size-2 rounded-full", i < cur.done ? "bg-[var(--nook-accent)]" : "bg-muted-foreground/30")} />
          ))}
        </p>
      )}
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">這段還沒選任務</p>
  );

  if (size !== "l")
    return (
      <div className="flex h-full flex-col gap-2">
        <Caption icon={Target}>現在讀的</Caption>
        {current}
        <div className="nook-widget-ctl mt-auto">
          {cur && !cur.completedAt ? (
            <Button size="sm" variant="ghost" className="-ml-2" onClick={() => void setTaskCompleted(cur.id, true)}>
              <Check className="size-4" />
              這項做完了
            </Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => useRoomUi.getState().openPanel("tasks")}>
              <ListTodo className="size-4" />
              選一個
            </Button>
          )}
        </div>
      </div>
    );
  // large: the current one, then today's list — tick them off, or pick one for this session
  return (
    <div className="flex h-full flex-col gap-2">
      <Caption icon={Target}>現在讀的</Caption>
      {current}
      <Caption className="mt-2">今天還有 {open.length} 項</Caption>
      <ul className="nook-widget-ctl -mx-1 flex min-h-0 flex-1 flex-col overflow-hidden">
        {open.slice(0, 6).map((t) => (
          <li key={t.id} className="flex items-center gap-2 px-1 py-1 text-sm">
            <Checkbox aria-label={`完成「${t.title}」`} checked={false} onCheckedChange={() => void setTaskCompleted(t.id, true)} />
            <Button
              size="sm"
              variant="ghost"
              className={cn("h-7 min-w-0 flex-1 justify-start truncate px-1.5 font-normal", t.id === taskId && "font-medium text-foreground")}
              onClick={() => useTimer.getState().linkTask(t.id, t.subjectId ?? undefined)}
            >
              {t.title}
            </Button>
          </li>
        ))}
        {open.length === 0 && <li className="px-1 text-sm text-muted-foreground">今天的都做完了</li>}
      </ul>
    </div>
  );
}

/* ---------------- exam ---------------- */

function ExamBody({ size }: BodyProps) {
  const now = useNow(60_000);
  const rows = useLiveQuery(() => getDb().exams.toArray(), []);
  const next = (rows ?? []).filter((e) => e.deletedAt == null && e.at > now).sort((a, b) => a.at - b.at);
  const when = (at: number) =>
    new Date(at).toLocaleDateString("zh-TW", {
      month: "short",
      day: "numeric",
      weekday: "short",
    });
  if (!next.length)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={CalendarClock}>考試倒數</Caption>
        <p className="mt-1 text-xs text-muted-foreground">還沒有要考的試，在「任務」面板加。</p>
      </div>
    );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={CalendarClock}>考試倒數</Caption>
        <p className="mt-1 truncate text-sm font-medium">{next[0].name}</p>
        <p className="text-lg leading-snug font-semibold tabular-nums">{formatCountdown(next[0].at, now)}</p>
        <p className="mt-auto text-xs text-muted-foreground">{when(next[0].at)}</p>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <Caption icon={CalendarClock}>考試倒數</Caption>
      <p className="mt-1 truncate text-base font-medium">{next[0].name}</p>
      <p className="text-xl leading-snug font-semibold tabular-nums">{formatCountdown(next[0].at, now)}</p>
      <p className="text-xs text-muted-foreground">{when(next[0].at)}</p>
      {next.length > 1 && (
        <ul className="mt-auto flex flex-col gap-0.5">
          {next.slice(1, 3).map((e) => (
            <li key={e.id} className="flex items-baseline gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate text-foreground/85">{e.name}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{formatCountdown(e.at, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- pinned notes ---------------- */

function NotesBody({ size }: BodyProps) {
  const pins = useAlarms((s) => s.pins);
  return (
    <div className="flex h-full flex-col gap-1.5">
      <Caption icon={Pin}>便利貼</Caption>
      {pins.length ? (
        <ul className="flex flex-col gap-1">
          {pins.slice(0, size === "l" ? 8 : size === "s" ? 4 : 3).map((p) => (
            <li key={p.id} className="flex items-start gap-2 text-sm">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" aria-hidden />
              <span className={size === "l" ? "line-clamp-2" : "truncate"}>{p.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Button size="sm" variant="secondary" className="nook-widget-ctl mt-auto self-start" onClick={() => useRoomUi.getState().setSettings(true, "alarms")}>
          <Pin className="size-4" />
          釘一句話
        </Button>
      )}
    </div>
  );
}

/** what a tap on a widget opens */
const panel = (p: Panel) => () => useRoomUi.getState().openPanel(p);
const settingsAt = (t: SettingsTab) => () => useRoomUi.getState().setSettings(true, t);

const GOALS = (unit: string, list: number[]) => [{ value: "0", label: "不設" }, ...list.map((n) => ({ value: String(n), label: `${n} ${unit}` }))];

export const WIDGETS: WidgetDef[] = [
  {
    id: "clock",
    open: () => useRoomPrefs.getState().set({ mode: "home" }),
    name: "時鐘",
    desc: "現在幾點；計時中顯示剩下的時間和控制",
    icon: Clock3,
    category: "time",
    sizes: ["s", "m", "l"],
    initial: "m",
    options: [
      { key: "seconds", label: "秒數", choices: ON_OFF, initial: "off" },
      { key: "date", label: "日期", choices: ON_OFF, initial: "on" },
    ],
    Body: ClockBody,
  },
  {
    id: "countdown",
    name: "倒數",
    desc: "煮泡麵、洗衣服：跟番茄鐘分開的倒數",
    icon: Timer,
    category: "time",
    sizes: ["s", "m"],
    initial: "s",
    Body: CountdownBody,
  },
  {
    id: "alarm",
    open: settingsAt("alarms"),
    name: "鬧鐘",
    desc: "下一個鬧鐘或提醒",
    icon: AlarmClock,
    category: "time",
    sizes: ["s"],
    initial: "s",
    Body: AlarmBody,
  },
  {
    id: "calendar",
    open: panel("tasks"),
    name: "月曆",
    desc: "今天幾號；大的看整個月，有考試和任務的日子有點",
    icon: CalendarDays,
    category: "time",
    sizes: ["s", "l"],
    initial: "s",
    options: [
      {
        key: "first",
        label: "一週從",
        choices: [
          { value: "mon", label: "週一" },
          { value: "sun", label: "週日" },
        ],
        initial: "mon",
      },
    ],
    Body: CalendarBody,
  },
  {
    id: "today",
    open: settingsAt("stats"),
    name: "今天",
    desc: "今天專注了多久、幾顆番茄、連續幾天",
    icon: Flame,
    category: "study",
    sizes: ["s", "m"],
    initial: "s",
    options: [
      {
        key: "goal",
        label: "每日目標",
        choices: GOALS("分", [60, 120, 180, 240]),
        initial: "0",
      },
    ],
    Body: TodayBody,
  },
  {
    id: "week",
    open: settingsAt("stats"),
    name: "本週",
    desc: "這 7 天每天讀了多久",
    icon: ChartNoAxesColumn,
    category: "study",
    sizes: ["s", "m"],
    initial: "m",
    options: [
      {
        key: "goal",
        label: "每週目標",
        choices: GOALS("小時", [5, 10, 15, 20, 30]),
        initial: "0",
      },
    ],
    Body: WeekBody,
  },
  {
    id: "task",
    open: panel("tasks"),
    name: "現在讀的",
    desc: "這段計時選的任務；大的還列出今天的任務",
    icon: Target,
    category: "study",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: TaskBody,
  },
  {
    id: "exam",
    open: panel("tasks"),
    name: "考試倒數",
    desc: "最近的考試還有多久",
    icon: CalendarClock,
    category: "study",
    sizes: ["s", "m"],
    initial: "s",
    Body: ExamBody,
  },
  {
    id: "notes",
    open: settingsAt("alarms"),
    name: "便利貼",
    desc: "釘在畫面上的話",
    icon: Pin,
    category: "study",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: NotesBody,
  },
  {
    id: "weather",
    open: settingsAt("scene"),
    name: "天氣",
    desc: "窗外的天氣；中的加上日出日落",
    icon: CloudSun,
    category: "room",
    sizes: ["s", "m"],
    initial: "s",
    options: [
      {
        key: "unit",
        label: "溫度",
        choices: [
          { value: "c", label: "°C" },
          { value: "f", label: "°F" },
        ],
        initial: "c",
      },
    ],
    Body: WeatherBody,
  },
  {
    id: "music",
    open: panel("music"),
    name: "正在播放",
    desc: "現在的歌和播放控制",
    icon: Music2,
    category: "room",
    sizes: ["s", "m"],
    initial: "m",
    Body: MusicBody,
  },
  {
    id: "sounds",
    open: panel("sounds"),
    name: "音景",
    desc: "一鍵開關雨聲、營火、咖啡廳…",
    icon: Waves,
    category: "room",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: SoundsBody,
  },
  {
    id: "together",
    open: panel("together"),
    name: "一起讀",
    desc: "房間裡有誰、幾個人在專注",
    icon: Users,
    category: "room",
    sizes: ["s", "m"],
    initial: "s",
    Body: TogetherBody,
  },
  {
    id: "quote",
    name: "每日一句",
    desc: "每天換一句",
    icon: Quote,
    category: "room",
    sizes: ["s", "m"],
    initial: "m",
    Body: QuoteBody,
  },
];
