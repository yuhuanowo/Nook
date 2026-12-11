"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AlarmClock, CalendarDays, Clock3, Globe, Pause, Play, Plus, RotateCcw, SkipForward, Timer, X } from "lucide-react";
import { Button, IconButton, Switch, Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { formatMs, useRemainingMs, useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { PHASE_LABEL, formatClock, hhmm } from "@/features/room/copy";
import { dateText, useClockFont } from "@/features/room/clock/BigClock";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useAlarms } from "@/features/alarms/store";
import { useCountdownLeft } from "@/features/alarms/useCountdown";
import { describeNext, nextOccurrence } from "@/features/alarms/due";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import { Caption, type BodyProps } from "./parts";
import { Empty, Hero, Meta, Ring, TINT } from "./kit";
import { eventDay, useCalendarEvents } from "./useCalendarEvents";

const WEEK = "日一二三四五六";

/* ================= the timer, shared ================= */

function useTimerView() {
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const minutes = useTimer((s) => s.minutes);
  const round = useTimer((s) => s.round);
  const per = useTimer((s) => s.roundsBeforeLong);
  const taskId = useTimer((s) => s.taskId);
  const remaining = useRemainingMs();
  const total = minutes[phase] * 60_000;
  return {
    status,
    phase,
    remaining,
    total,
    progress: total > 0 ? 1 - remaining / total : 0,
    round: Math.min(round + (phase === "focus" ? 1 : 0), per),
    per,
    taskId,
    running: status === "running",
    active: status !== "idle",
    // says exactly what pressing it does (after a focus it starts the break, not a focus)
    label: status === "running" ? "暫停" : `${status === "paused" ? "繼續" : "開始"}${PHASE_LABEL[phase]}`,
  };
}

function TimerControls({ vertical, compact }: { vertical?: boolean; compact?: boolean }) {
  const t = useTimerView();
  return (
    <Toolbar label="計時" orientation={vertical ? "vertical" : "horizontal"} className="nook-widget-ctl w-fit shrink-0">
      {t.active && !compact && <ToolbarItem label="重設" icon={<RotateCcw />} onClick={timer.reset} />}
      <ToolbarItem label={t.label} icon={t.running ? <Pause /> : <Play />} emphasis showLabel={!vertical && !compact} onClick={() => timer.toggle()} />
      {t.active && !compact && <ToolbarItem label="跳過這段" icon={<SkipForward />} onClick={timer.skip} />}
    </Toolbar>
  );
}

/* ================= clock ================= */

/** An analog face: ticks, hands, the second hand in the tint; a ring of what's left when a timer runs. */
function AnalogFace({ now, size, seconds, progress }: { now: number; size: number; seconds: boolean; progress: number | null }) {
  const d = new Date(now);
  const h = (d.getHours() % 12) + d.getMinutes() / 60;
  const m = d.getMinutes() + d.getSeconds() / 60;
  const s = d.getSeconds();
  const c = size / 2;
  const hand = (deg: number, len: number, w: number, color: string) => (
    <line x1={c} y1={c} x2={c + len * Math.sin((deg * Math.PI) / 180)} y2={c - len * Math.cos((deg * Math.PI) / 180)} stroke={color} strokeWidth={w} strokeLinecap="round" />
  );
  const face = (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${d.getHours()} 點 ${d.getMinutes()} 分`} suppressHydrationWarning>
      <circle cx={c} cy={c} r={c - 1} fill="currentColor" fillOpacity={0.06} />
      {Array.from({ length: 60 }, (_, i) => {
        const major = i % 5 === 0;
        const a = (i * 6 * Math.PI) / 180;
        const r1 = c - 4;
        const r2 = c - (major ? 11 : 7);
        return (
          <line
            key={i}
            x1={c + r1 * Math.sin(a)}
            y1={c - r1 * Math.cos(a)}
            x2={c + r2 * Math.sin(a)}
            y2={c - r2 * Math.cos(a)}
            stroke="currentColor"
            strokeOpacity={major ? 0.85 : 0.3}
            strokeWidth={major ? 2 : 1}
            strokeLinecap="round"
          />
        );
      })}
      {hand(h * 30, c * 0.5, size > 120 ? 5 : 3.5, "currentColor")}
      {hand(m * 6, c * 0.74, size > 120 ? 3.5 : 2.5, "currentColor")}
      {seconds && hand(s * 6, c * 0.8, 1.5, TINT)}
      <circle cx={c} cy={c} r={size > 120 ? 4 : 3} fill={TINT} />
    </svg>
  );
  if (progress === null) return face;
  return (
    <Ring value={progress} size={size + 12} stroke={4} label="這段的進度">
      {face}
    </Ring>
  );
}

export function ClockBody({ size, opts }: BodyProps) {
  const now = useNow();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const t = useTimerView();
  const analog = opts.style === "analog";
  const seconds = opts.seconds === "on";
  const showDate = opts.date !== "off";
  const d = new Date(now);
  const { time, ampm } = formatClock(d, hour12);
  const big = t.active ? formatMs(t.remaining) : seconds ? `${time}:${String(d.getSeconds()).padStart(2, "0")}` : time;
  // running: what's running; between phases: what comes next; otherwise just the day
  const caption = t.active ? `${PHASE_LABEL[t.phase]}${t.running ? "中" : "暫停中"}` : t.phase !== "focus" ? `接下來${PHASE_LABEL[t.phase]}` : `週${WEEK[d.getDay()]}`;
  const digits = (cls: string) => (
    <Hero className={cn(font, cls)}>
      {big}
      {!t.active && ampm && <span className="ml-1 text-[.32em] font-medium">{ampm}</span>}
    </Hero>
  );
  const sub = t.active ? `${hhmm(now + t.remaining, hour12)} ${t.phase === "focus" ? "結束" : "回到書桌"}` : dateText(d);

  if (analog) {
    if (size === "s") return <div className="grid h-full place-items-center">{<AnalogFace now={now} size={118} seconds={seconds} progress={t.active ? t.progress : null} />}</div>;
    if (size === "m")
      return (
        <div className="flex h-full items-center gap-4">
          <AnalogFace now={now} size={118} seconds={seconds} progress={t.active ? t.progress : null} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Caption icon={Clock3}>{caption}</Caption>
            {digits("text-[32px]")}
            {(showDate || t.active) && <Meta>{sub}</Meta>}
            <div className="mt-1">
              <TimerControls compact />
            </div>
          </div>
        </div>
      );
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <AnalogFace now={now} size={210} seconds={seconds} progress={t.active ? t.progress : null} />
        {(showDate || t.active) && <Meta className="text-sm">{sub}</Meta>}
        <TimerControls />
      </div>
    );
  }

  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Clock3}>{caption}</Caption>
        <div className="flex flex-1 items-center">{digits(seconds && !t.active ? "text-[30px]" : "text-[44px]")}</div>
        <div className="flex items-center justify-between">
          <Meta>{t.active ? sub : `${d.getMonth() + 1} 月 ${d.getDate()} 日`}</Meta>
          <IconButton label={t.label} icon={t.running ? <Pause /> : <Play />} onClick={() => timer.toggle()} className="nook-widget-ctl -my-1 -mr-1.5 size-8 [&_svg]:size-4" />
        </div>
      </div>
    );
  if (size === "m")
    return (
      <div className="flex h-full items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <Caption icon={Clock3}>{caption}</Caption>
          {digits(seconds && !t.active ? "text-[44px]" : "text-[56px]")}
          {(t.active || showDate) && <Meta>{sub}</Meta>}
        </div>
        <TimerControls vertical />
      </div>
    );
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <Caption>{caption}</Caption>
      {digits(seconds && !t.active ? "text-[60px]" : "text-[84px]")}
      {(showDate || t.active) && <Meta className="text-sm">{sub}</Meta>}
      <div className="mt-2">
        <TimerControls />
      </div>
    </div>
  );
}

/* ================= focus timer ================= */

export function FocusBody({ size }: BodyProps) {
  const t = useTimerView();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const now = useNow(1000);
  const task = useLiveQuery(() => (t.taskId ? getDb().tasks.get(t.taskId) : undefined), [t.taskId]);
  const left = formatMs(t.active ? t.remaining : t.total);
  const dots = (
    <span className="flex items-center gap-1" aria-label={`第 ${t.round} / ${t.per} 輪`}>
      {Array.from({ length: t.per }, (_, i) => (
        <span key={i} className="size-1.5 rounded-full" style={{ background: i < t.round ? TINT : "color-mix(in srgb, currentColor 22%, transparent)" }} />
      ))}
    </span>
  );
  const what = task?.title ?? (t.phase === "focus" ? "還沒選要讀什麼" : "休息一下");

  if (size === "s")
    return (
      <div className="grid h-full place-items-center">
        <Ring value={t.active ? t.progress : 0} size={112} stroke={8} label="這段的進度">
          <Hero className="text-[26px]">{left}</Hero>
          <span className="mt-1 text-[11px] text-muted-foreground">{PHASE_LABEL[t.phase]}</span>
          <IconButton label={t.label} icon={t.running ? <Pause /> : <Play />} onClick={() => timer.toggle()} className="nook-widget-ctl mt-0.5 size-7 [&_svg]:size-3.5" />
        </Ring>
      </div>
    );
  if (size === "m")
    return (
      <div className="flex h-full items-center gap-4">
        <Ring value={t.active ? t.progress : 0} size={112} stroke={8} label="這段的進度">
          <Hero className="text-[24px]">{left}</Hero>
          <span className="mt-1 text-[11px] text-muted-foreground">{PHASE_LABEL[t.phase]}</span>
        </Ring>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 self-stretch">
          <Caption icon={Timer}>專注計時</Caption>
          <p className="line-clamp-2 text-sm font-medium">{what}</p>
          {dots}
          {t.active && <Meta>{`${hhmm(now + t.remaining, hour12)} ${t.phase === "focus" ? "結束" : "回到書桌"}`}</Meta>}
          <div className="mt-auto">
            <TimerControls compact />
          </div>
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <Caption icon={Timer}>專注計時 · 第 {t.round} 輪</Caption>
      <Ring value={t.active ? t.progress : 0} size={180} stroke={11} label="這段的進度">
        <Hero className="text-[44px]">{left}</Hero>
        <span className="mt-1 text-xs text-muted-foreground">{PHASE_LABEL[t.phase]}</span>
      </Ring>
      <p className="line-clamp-1 max-w-full text-sm font-medium">{what}</p>
      <TimerControls />
    </div>
  );
}

/* ================= countdown ================= */

export function CountdownBody({ size }: BodyProps) {
  const c = useAlarms((s) => s.countdown);
  const left = useCountdownLeft();
  const s = useAlarms.getState();
  const running = !!c?.endsAt;
  if (!c || (!c.endsAt && !c.left)) {
    const presets = size === "s" ? [5, 15, 25, 45] : [3, 5, 10, 15, 25, 45];
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Timer}>倒數</Caption>
        <p className="mt-1 text-sm text-foreground/85">煮泡麵、洗衣服、小睡一下</p>
        <div className={cn("nook-widget-ctl mt-auto grid gap-1.5", size === "s" ? "grid-cols-2" : "grid-cols-6")}>
          {presets.map((m) => (
            <Button key={m} size="sm" variant="secondary" className="h-8 px-0 tabular-nums" onClick={() => s.startCountdown(m)} aria-label={`倒數 ${m} 分鐘`}>
              {m}
              <span className="text-[10px] text-muted-foreground">分</span>
            </Button>
          ))}
        </div>
      </div>
    );
  }
  const progress = c.total > 0 ? 1 - left / c.total : 0;
  const controls = (
    <div className="nook-widget-ctl flex items-center gap-1">
      <IconButton label={running ? "暫停倒數" : "繼續倒數"} icon={running ? <Pause /> : <Play />} onClick={running ? s.pauseCountdown : s.resumeCountdown} className="size-8 [&_svg]:size-4" />
      <IconButton label="取消倒數" icon={<X />} onClick={s.clearCountdown} className="size-8 [&_svg]:size-4" />
    </div>
  );
  if (size === "s")
    return (
      <div className="grid h-full place-items-center">
        <Ring value={progress} size={112} stroke={8} label="倒數進度">
          <Hero className="text-[26px]">{formatMs(left)}</Hero>
          <div className="mt-1 scale-90">{controls}</div>
        </Ring>
      </div>
    );
  return (
    <div className="flex h-full items-center gap-4">
      <Ring value={progress} size={112} stroke={8} label="倒數進度">
        <Timer className="size-6" style={{ color: TINT }} aria-hidden />
      </Ring>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Caption icon={Timer}>{running ? "倒數中" : "倒數暫停"}</Caption>
        <Hero className="text-[44px]">{formatMs(left)}</Hero>
        <Meta>{Math.round(c.total / 60_000)} 分鐘的倒數</Meta>
        {controls}
      </div>
    </div>
  );
}

/* ================= alarms ================= */

export function AlarmBody({ size }: BodyProps) {
  const alarms = useAlarms((s) => s.alarms);
  const update = useAlarms((s) => s.updateAlarm);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const now = useNow(30_000);
  const list = alarms.filter((a) => !a.id.startsWith("snooze-"));
  const upcoming = list
    .filter((a) => a.on)
    .map((a) => ({ a, at: nextOccurrence(a, now) }))
    .filter((x): x is { a: (typeof alarms)[number]; at: number } => x.at !== null)
    .sort((x, y) => x.at - y.at);
  const next = upcoming[0];
  const settings = () => useRoomUi.getState().setSettings(true, "alarms");
  if (!list.length)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={AlarmClock}>鬧鐘</Caption>
        <Empty
          icon={AlarmClock}
          compact={size === "s"}
          action={
            <Button size="sm" variant="secondary" onClick={settings}>
              <Plus className="size-4" />
              設定鬧鐘
            </Button>
          }
        >
          {size === "s" ? "還沒有鬧鐘" : "設個鬧鐘，讀到時間就提醒你休息或出門。"}
        </Empty>
      </div>
    );
  const head = next ? (
    <>
      <Hero className={size === "s" ? "text-[38px]" : "text-[44px]"}>{hhmm(next.at, hour12)}</Hero>
      <p className="mt-1 truncate text-sm">{next.a.label || (next.a.kind === "alarm" ? "鬧鐘" : "提醒")}</p>
      <Meta>{describeNext(next.at, now, (d) => hhmm(d.getTime(), hour12))}</Meta>
    </>
  ) : (
    <p className="mt-2 text-sm text-muted-foreground">鬧鐘都關著</p>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={AlarmClock}>{next?.a.kind === "reminder" ? "下一個提醒" : "下一個鬧鐘"}</Caption>
        <div className="mt-auto">{head}</div>
      </div>
    );
  // medium: the next one, and every alarm with its switch (iOS)
  return (
    <div className="grid h-full grid-cols-[1fr_1.15fr] gap-4">
      <div className="flex min-w-0 flex-col">
        <Caption icon={AlarmClock}>{next?.a.kind === "reminder" ? "下一個提醒" : "下一個鬧鐘"}</Caption>
        <div className="mt-auto">{head}</div>
      </div>
      <ul className="nook-widget-ctl flex min-w-0 flex-col justify-center gap-1.5">
        {list.slice(0, 4).map((a) => (
          <li key={a.id} className="flex items-center gap-2">
            <span className={cn("min-w-0 flex-1 truncate text-sm tabular-nums", !a.on && "text-muted-foreground")}>
              {hhmm(new Date().setHours(Number(a.time.slice(0, 2)), Number(a.time.slice(3, 5)), 0, 0), hour12)}
              <span className="ml-1.5 text-xs text-muted-foreground">{a.label}</span>
            </span>
            <Switch label={`${a.label || "鬧鐘"} ${a.on ? "開" : "關"}`} checked={a.on} onCheckedChange={(v) => update(a.id, { on: v })} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ================= world clock ================= */

const CITY_SETS: Record<string, { name: string; tz: string }[]> = {
  asia: [
    { name: "東京", tz: "Asia/Tokyo" },
    { name: "首爾", tz: "Asia/Seoul" },
    { name: "新加坡", tz: "Asia/Singapore" },
    { name: "雪梨", tz: "Australia/Sydney" },
  ],
  west: [
    { name: "倫敦", tz: "Europe/London" },
    { name: "巴黎", tz: "Europe/Paris" },
    { name: "紐約", tz: "America/New_York" },
    { name: "洛杉磯", tz: "America/Los_Angeles" },
  ],
  study: [
    { name: "東京", tz: "Asia/Tokyo" },
    { name: "倫敦", tz: "Europe/London" },
    { name: "紐約", tz: "America/New_York" },
    { name: "墨爾本", tz: "Australia/Melbourne" },
  ],
};
export const CITY_SET_CHOICES = [
  { value: "asia", label: "亞洲" },
  { value: "west", label: "歐美" },
  { value: "study", label: "留學熱門" },
];

function cityTime(now: number, tz: string, hour12: boolean) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(now));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const h = get("hour") % 24;
  const m = get("minute");
  const theirDay = Date.UTC(get("year"), get("month") - 1, get("day"));
  const local = new Date(now);
  const ourDay = Date.UTC(local.getFullYear(), local.getMonth(), local.getDate());
  const diff = Math.round((theirDay - ourDay) / 86_400_000);
  const off = Math.round(((theirDay + (h * 60 + m) * 60_000 - (ourDay + (local.getHours() * 60 + local.getMinutes()) * 60_000)) / 3_600_000) * 2) / 2;
  const label = hour12 ? `${h % 12 || 12}:${String(m).padStart(2, "0")}` : `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return { h, m, label, day: diff === 0 ? "今天" : diff > 0 ? "明天" : "昨天", off: `${off >= 0 ? "+" : ""}${off} 小時`, night: h < 6 || h >= 19 };
}

export function WorldClockBody({ size, opts }: BodyProps) {
  const now = useNow(30_000);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const cities = CITY_SETS[opts.cities] ?? CITY_SETS.asia;
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Globe}>世界時鐘</Caption>
        <ul className="mt-auto flex flex-col gap-2">
          {cities.slice(0, 2).map((c) => {
            const t = cityTime(now, c.tz, hour12);
            return (
              <li key={c.tz}>
                <p className="text-xs text-muted-foreground">
                  {c.name} · {t.day}
                </p>
                <Hero className="text-[24px]">{t.label}</Hero>
              </li>
            );
          })}
        </ul>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <Caption icon={Globe}>世界時鐘</Caption>
      <ul className="mt-auto grid grid-cols-4 gap-2">
        {cities.map((c) => {
          const t = cityTime(now, c.tz, hour12);
          return (
            <li key={c.tz} className="flex flex-col items-center gap-1.5 text-center">
              <span className={cn("rounded-full p-0.5", t.night ? "bg-foreground/10 text-foreground" : "bg-white text-neutral-900")}>
                <AnalogFace now={new Date(new Date(now).setHours(t.h, t.m, 0, 0)).getTime()} size={size === "l" ? 64 : 52} seconds={false} progress={null} />
              </span>
              <span className="text-xs font-medium">{c.name}</span>
              <span className="text-[10px] text-muted-foreground tabular-nums">
                {t.day} {t.off}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ================= calendar ================= */

export function CalendarBody({ size, opts }: BodyProps) {
  const now = useNow(60_000);
  const d = new Date(now);
  const monday = opts.first !== "sun";
  const exams = useLiveQuery(() => getDb().exams.toArray(), []);
  const tasks = useLiveQuery(() => getDb().tasks.toArray(), []);
  const events = useCalendarEvents();
  const today = dayKey(now);
  // up to two dots a day: an exam (tint), your calendar's events (its colour), a task (grey)
  const marks = useMemo(() => {
    const m = new Map<string, string[]>();
    const add = (day: string, c: string) => {
      const l = m.get(day) ?? [];
      if (!l.includes(c)) l.push(c);
      m.set(day, l);
    };
    for (const e of exams ?? []) if (!e.deletedAt) add(dayKey(e.at), TINT);
    for (const ev of events) add(eventDay(ev), ev.color ?? "var(--muted-foreground)");
    for (const t of tasks ?? []) if (!t.deletedAt && t.day && !t.completedAt) add(t.day, "color-mix(in srgb, currentColor 45%, transparent)");
    return m;
  }, [exams, tasks, events]);
  // what's coming: exams, planned tasks and your events, soonest first
  const upcoming = useMemo(() => {
    const items: { key: string; day: string; time: string; title: string; color: string }[] = [];
    for (const e of exams ?? []) if (!e.deletedAt && e.at >= now) items.push({ key: `e${e.id}`, day: dayKey(e.at), time: new Date(e.at).toTimeString().slice(0, 5), title: e.name, color: TINT });
    for (const t of tasks ?? []) if (!t.deletedAt && !t.completedAt && t.day && t.day >= today) items.push({ key: `t${t.id}`, day: t.day, time: "", title: t.title, color: "var(--muted-foreground)" });
    for (const ev of events)
      if (ev.allDay || Number(ev.end) > now)
        items.push({ key: ev.id, day: eventDay(ev), time: ev.allDay ? "" : new Date(Number(ev.start)).toTimeString().slice(0, 5), title: ev.title, color: ev.color ?? "var(--muted-foreground)" });
    return items.sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
  }, [exams, tasks, events, now, today]);
  const nextToday = upcoming.find((x) => x.day === today);
  const dayLabel = (k: string) => (k === today ? "今天" : `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`);

  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <p className="text-xs font-semibold" style={{ color: TINT }}>
          週{WEEK[d.getDay()]}
        </p>
        <Hero className="text-[56px]">{d.getDate()}</Hero>
        {nextToday ? (
          <p className="mt-auto flex min-w-0 items-center gap-1.5 text-xs">
            <span className="h-3 w-0.5 shrink-0 rounded-full" style={{ background: nextToday.color }} aria-hidden />
            {nextToday.time && <span className="shrink-0 text-muted-foreground tabular-nums">{nextToday.time}</span>}
            <span className="truncate">{nextToday.title}</span>
          </p>
        ) : (
          <Meta className="mt-auto text-sm">今天沒有安排</Meta>
        )}
      </div>
    );

  if (size === "m") {
    // this week as a strip, and what's next
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + (monday ? 6 : 0)) % 7));
    const days = Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    return (
      <div className="flex h-full flex-col">
        <p className="text-xs font-semibold" style={{ color: TINT }}>
          {d.getMonth() + 1} 月 · 週{WEEK[d.getDay()]}
        </p>
        <div className="mt-1.5 grid grid-cols-7 text-center">
          {days.map((x) => {
            const k = dayKey(x);
            const isToday = k === today;
            const dots = marks.get(k) ?? [];
            return (
              <div key={k} className="flex flex-col items-center gap-0.5">
                <span className="text-[10px] text-muted-foreground">{WEEK[x.getDay()]}</span>
                <span className={cn("grid size-7 place-items-center rounded-full text-sm tabular-nums", isToday && "font-semibold text-white")} style={isToday ? { background: TINT } : undefined}>
                  {x.getDate()}
                </span>
                <span className="flex h-1 gap-0.5" aria-hidden>
                  {dots.slice(0, 3).map((c) => (
                    <span key={c} className="size-1 rounded-full" style={{ background: c }} />
                  ))}
                </span>
              </div>
            );
          })}
        </div>
        <ul className="mt-auto flex flex-col gap-1">
          {upcoming.slice(0, 2).map((x) => (
            <li key={x.key} className="flex min-w-0 items-center gap-2 text-xs">
              <span className="h-3.5 w-0.5 shrink-0 rounded-full" style={{ background: x.color }} aria-hidden />
              <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{x.time || dayLabel(x.day)}</span>
              <span className="truncate">{x.title}</span>
              {x.time && x.day !== today && <span className="ml-auto shrink-0 text-muted-foreground">{dayLabel(x.day)}</span>}
            </li>
          ))}
          {upcoming.length === 0 && <li className="text-xs text-muted-foreground">這週沒有安排</li>}
        </ul>
      </div>
    );
  }

  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const lead = (first.getDay() + (monday ? 6 : 0)) % 7;
  const count = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const heads = monday ? "一二三四五六日" : WEEK;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold" style={{ color: TINT }}>
          {d.getMonth() + 1} 月
        </p>
        <Meta>{d.getFullYear()}</Meta>
      </div>
      <div className="mt-2 grid grid-cols-7 content-start gap-y-0.5 text-center text-[11px] tabular-nums">
        {[...heads].map((h) => (
          <span key={h} className="pb-1 text-muted-foreground">
            {h}
          </span>
        ))}
        {cells.map((n, i) => {
          if (!n) return <span key={i} />;
          const key = dayKey(new Date(d.getFullYear(), d.getMonth(), n));
          const dots = marks.get(key) ?? [];
          const isToday = n === d.getDate();
          const past = key < today;
          return (
            <span key={i} className="relative flex h-7 items-center justify-center">
              <span
                className={cn("grid size-6 place-items-center rounded-full", isToday && "font-semibold text-white", past && !isToday && "text-muted-foreground")}
                style={isToday ? { background: TINT } : undefined}
              >
                {n}
              </span>
              {dots.length > 0 && !isToday && (
                <span className="absolute bottom-0 flex gap-0.5" aria-hidden>
                  {dots.slice(0, 2).map((c) => (
                    <span key={c} className="size-1 rounded-full" style={{ background: c }} />
                  ))}
                </span>
              )}
            </span>
          );
        })}
      </div>
      {upcoming[0] && (
        <p className="mt-auto flex min-w-0 items-center gap-2 border-t border-foreground/10 pt-2 text-xs">
          <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="shrink-0 text-muted-foreground tabular-nums">{upcoming[0].time || dayLabel(upcoming[0].day)}</span>
          <span className="truncate">{upcoming[0].title}</span>
        </p>
      )}
    </div>
  );
}
