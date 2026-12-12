"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AlarmClock, CalendarDays, Clock3, Globe, Pause, Play, Plus, RotateCcw, SkipForward, Timer, X } from "lucide-react";
import { Badge, Button, Calendar, IconButton, Input, Switch, Toolbar, ToolbarItem, calendarDay, cn } from "@yuhuanowo/yunui";
import { formatMs, useRemainingMs, useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { PHASE_LABEL, formatClock, hhmm } from "@/features/room/copy";
import { dateText, useClockFont } from "@/features/room/clock/BigClock";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { newExam } from "@/features/exams";
import { useAlarms } from "@/features/alarms/store";
import { useCountdownLeft } from "@/features/alarms/useCountdown";
import { describeNext, nextOccurrence } from "@/features/alarms/due";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import { Caption, type BodyProps } from "./parts";
import { Empty, Hero, Meta, Ring, TINT } from "./kit";
import { useAgenda, type AgendaItem } from "./useCalendarEvents";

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
  const hour12 = useRoomPrefs((x) => x.hour12);
  const [custom, setCustom] = useState("");
  const s = useAlarms.getState();
  const running = !!c?.endsAt;
  if (!c || (!c.endsAt && !c.left)) {
    const presets = size === "s" ? [5, 15, 25, 45] : [3, 5, 10, 15, 25, 45];
    const mins = Number(custom);
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Timer}>倒數</Caption>
        {size === "s" ? (
          <p className="mt-1 text-sm text-foreground/85">煮泡麵、小睡一下</p>
        ) : (
          // any length: type the minutes
          <form
            className="nook-widget-ctl mt-1.5 flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (mins > 0 && mins <= 600) s.startCountdown(mins);
            }}
          >
            <Input
              type="number"
              inputMode="decimal"
              min={0.5}
              max={600}
              step="any"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="自訂分鐘"
              aria-label="自訂倒數分鐘"
              className="h-8 w-28 text-sm"
            />
            <Button type="submit" size="sm" variant="secondary" className="h-8" disabled={!(mins > 0 && mins <= 600)}>
              <Play className="size-3.5" />
              開始
            </Button>
          </form>
        )}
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
      {size !== "s" && (
        <Button size="sm" variant="ghost" className="h-8 px-2 text-xs tabular-nums" onClick={() => s.extendCountdown(1)} aria-label="多 1 分鐘">
          +1 分
        </Button>
      )}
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
        <Meta>
          {running && c.endsAt ? `${hhmm(c.endsAt, hour12)} 響 · ` : ""}
          {Math.round(c.total / 60_000)} 分鐘的倒數
        </Meta>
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

/** every city you can pick for a slot (widget options c1–c4) */
export const CITIES: { name: string; tz: string }[] = [
  { name: "東京", tz: "Asia/Tokyo" },
  { name: "首爾", tz: "Asia/Seoul" },
  { name: "上海", tz: "Asia/Shanghai" },
  { name: "香港", tz: "Asia/Hong_Kong" },
  { name: "新加坡", tz: "Asia/Singapore" },
  { name: "曼谷", tz: "Asia/Bangkok" },
  { name: "新德里", tz: "Asia/Kolkata" },
  { name: "杜拜", tz: "Asia/Dubai" },
  { name: "雪梨", tz: "Australia/Sydney" },
  { name: "墨爾本", tz: "Australia/Melbourne" },
  { name: "奧克蘭", tz: "Pacific/Auckland" },
  { name: "倫敦", tz: "Europe/London" },
  { name: "巴黎", tz: "Europe/Paris" },
  { name: "柏林", tz: "Europe/Berlin" },
  { name: "阿姆斯特丹", tz: "Europe/Amsterdam" },
  { name: "莫斯科", tz: "Europe/Moscow" },
  { name: "紐約", tz: "America/New_York" },
  { name: "多倫多", tz: "America/Toronto" },
  { name: "芝加哥", tz: "America/Chicago" },
  { name: "洛杉磯", tz: "America/Los_Angeles" },
  { name: "溫哥華", tz: "America/Vancouver" },
  { name: "聖保羅", tz: "America/Sao_Paulo" },
  { name: "檀香山", tz: "Pacific/Honolulu" },
];
export const CITY_CHOICES = CITIES.map((c) => ({ value: c.tz, label: c.name }));
export const CITY_DEFAULT_TZ = ["Asia/Tokyo", "Europe/London", "America/New_York", "Australia/Sydney"];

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
  // each slot is its own option (c1–c4, 編輯小工具)
  const cities = [1, 2, 3, 4].map((i) => CITIES.find((c) => c.tz === (opts[`c${i}`] ?? CITY_DEFAULT_TZ[i - 1])) ?? CITIES[0]);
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

const CAL_WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const calLabels = {
  previous: "上個月",
  next: "下個月",
  today: "今天",
  grid: "月曆",
  day: (d: string, n: number) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日${n ? `，有 ${n} 件事` : ""}`,
};

/** "今天" · "明天" · "12/24 週四" */
function dayName(day: string, today: string) {
  if (day === today) return "今天";
  if (day === calendarDay.addDays(today, 1)) return "明天";
  const d = calendarDay.parse(day);
  return `${d.getMonth() + 1}/${d.getDate()} 週${CAL_WEEK[d.getDay()]}`;
}

/** One line of the agenda: a coloured bar, the time (or 全天), what it is. */
function AgendaRow({ item, showDay, today }: { item: AgendaItem; showDay?: boolean; today: string }) {
  return (
    <li className="flex min-w-0 items-center gap-2 text-xs">
      <span className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: item.color }} aria-hidden />
      <span className={cn("shrink-0 whitespace-nowrap text-muted-foreground tabular-nums", showDay ? "min-w-[4.25rem]" : "w-[3.25rem]")}>
        {showDay ? dayName(item.day, today) : item.time || "全天"}
      </span>
      <span className={cn("min-w-0 flex-1 truncate", item.done && "text-muted-foreground line-through")}>{item.title}</span>
      {item.kind === "exam" && (
        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[10px]">
          考試
        </Badge>
      )}
      {showDay && item.time && <span className="shrink-0 text-muted-foreground tabular-nums">{item.time}</span>}
    </li>
  );
}

export function CalendarBody({ size, opts }: BodyProps) {
  const now = useNow(60_000);
  const today = dayKey(now);
  const weekStartsOn = opts.first === "sun" ? 0 : 1;
  // the month (or week) on screen, and the day picked; both start at today
  const [view, setView] = useState(today);
  const [picked, setPicked] = useState(today);
  const months = useMemo(() => {
    const m = view.slice(0, 7);
    const next = calendarDay.addMonths(`${m}-01`, 1).slice(0, 7);
    return m === today.slice(0, 7) ? [m, next] : [m];
  }, [view, today]);
  const agenda = useAgenda(months);
  const marks = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const [day, items] of agenda) out[day] = [...new Set(items.filter((x) => !x.done).map((x) => x.color))].slice(0, 3);
    return out;
  }, [agenda]);
  const of = (day: string) => (agenda.get(day) ?? []).filter((x) => !(x.kind === "task" && x.done && day < today));
  // what's next: from today onwards, across months
  const upcoming = useMemo(
    () =>
      [...agenda.entries()]
        .filter(([day]) => day >= today)
        .sort(([a], [b]) => a.localeCompare(b))
        .flatMap(([, items]) => items.filter((x) => !x.done && (x.day > today || !x.time || x.time >= new Date(now).toTimeString().slice(0, 5)))),
    [agenda, today, now],
  );

  if (size === "s") {
    const d = new Date(now);
    const next = upcoming[0];
    return (
      <div className="flex h-full flex-col">
        <p className="text-xs font-semibold text-primary">週{CAL_WEEK[d.getDay()]}</p>
        <Hero className="text-[52px]">{d.getDate()}</Hero>
        {next ? (
          <div className="mt-auto min-w-0">
            <Meta>{next.day === today ? (next.time ? `${next.time}` : "今天") : dayName(next.day, today)}</Meta>
            <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
              <span className="h-3 w-1 shrink-0 rounded-full" style={{ background: next.color }} aria-hidden />
              <span className="truncate">{next.title}</span>
            </p>
          </div>
        ) : (
          <Meta className="mt-auto">接下來沒有安排</Meta>
        )}
      </div>
    );
  }

  const list = (day: string, max: number) => {
    const items = of(day);
    const rest = day === today ? upcoming.filter((x) => x.day > today) : [];
    return (
      <div className="min-h-0 flex-1 overflow-hidden">
        <p className="mb-1 flex items-baseline gap-1.5 text-xs">
          <span className="font-semibold">{dayName(day, today)}</span>
          <span className="text-muted-foreground">{items.length ? `${items.length} 件事` : rest.length ? "沒有安排，接下來：" : "沒有安排"}</span>
        </p>
        <ul className="flex flex-col gap-1">
          {items.slice(0, max).map((x) => (
            <AgendaRow key={x.key} item={x} today={today} />
          ))}
        </ul>
        {/* nothing on the day and nothing coming: say so once, and offer the two ways to fill it */}
        {!items.length && !rest.length && max > 1 && (
          <div className="nook-widget-ctl mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={newExam}>
              <Plus className="size-4" />
              加考試
            </Button>
            <Button size="sm" variant="ghost" onClick={() => useRoomUi.getState().openPanel("tasks")}>
              排任務
            </Button>
          </div>
        )}
        {rest.length > 0 && items.length < max && (
          <>
            {items.length > 0 && <p className="mt-1.5 mb-1 text-xs font-semibold">接下來</p>}
            <ul className="flex flex-col gap-1">
              {rest.slice(0, max - items.length).map((x) => (
                <AgendaRow key={x.key} item={x} showDay today={today} />
              ))}
            </ul>
          </>
        )}
      </div>
    );
  };

  const calendar = (v: "month" | "week") => (
    <Calendar
      view={v}
      month={view}
      onMonthChange={(d) => {
        // moving month / week keeps the same day picked there (iOS)
        setView(d);
        setPicked(d);
      }}
      size="sm"
      selected={picked}
      onSelect={(d) => {
        setPicked(d);
        setView(d);
      }}
      today={today}
      marks={marks}
      weekStartsOn={weekStartsOn}
      weekdays={CAL_WEEK}
      formatMonth={(y, m) => (y === new Date(now).getFullYear() ? `${m} 月` : `${y} 年 ${m} 月`)}
      labels={v === "week" ? { ...calLabels, previous: "上一週", next: "下一週" } : calLabels}
    />
  );

  if (size === "m")
    return (
      <div className="flex h-full flex-col gap-1.5">
        {calendar("week")}
        {list(picked, 1)}
      </div>
    );
  return (
    <div className="flex h-full flex-col gap-2">
      {calendar("month")}
      <div className="flex min-h-0 flex-1 flex-col border-t border-border/60 pt-2">{list(picked, 3)}</div>
    </div>
  );
}
