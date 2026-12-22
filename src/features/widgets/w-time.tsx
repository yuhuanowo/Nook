"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { AlarmClock, Clock3, Globe, Pause, Play, Plus, RotateCcw, SkipForward, Timer, X } from "lucide-react";
import { Badge, Button, Calendar, IconButton, Input, Switch, Toolbar, ToolbarItem, calendarDay, cn } from "@yuhuanowo/yunui";
import { formatMs, formatTimer, useTimer, useTimerReading } from "@/features/timer/store";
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
import { Caption, WEEK_KEYS, type BodyProps, type WT } from "./parts";
import { Empty, Hero, Meta, Ring, TINT } from "./kit";
import { useAgenda, type AgendaItem } from "./useCalendarEvents";

/* ================= the timer, shared ================= */

function useTimerView() {
  const tt = useTranslations("widgets");
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const minutes = useTimer((s) => s.minutes);
  const round = useTimer((s) => s.round);
  const per = useTimer((s) => s.roundsBeforeLong);
  const taskId = useTimer((s) => s.taskId);
  const { ms: remaining, up } = useTimerReading();
  const total = minutes[phase] * 60_000;
  return {
    status,
    phase,
    remaining,
    /** a stopwatch: `remaining` is the time focused so far, and the ring fills once an hour */
    up,
    text: formatTimer(remaining, up),
    total,
    progress: up ? (remaining % 3_600_000) / 3_600_000 : total > 0 ? 1 - remaining / total : 0,
    round: Math.min(round + (phase === "focus" ? 1 : 0), per),
    per,
    taskId,
    running: status === "running",
    active: status !== "idle",
    phaseName: up ? tt("timer.stopwatch") : PHASE_LABEL[phase],
    // says exactly what pressing it does (after a focus it starts the break, not a focus)
    label:
      status === "running" ? tt("timer.pause") : status === "paused" ? tt("timer.resume", { phase: PHASE_LABEL[phase].toLowerCase() }) : tt("timer.start", { phase: PHASE_LABEL[phase].toLowerCase() }),
  };
}

function TimerControls({ vertical, compact }: { vertical?: boolean; compact?: boolean }) {
  const t = useTimerView();
  const tt = useTranslations("widgets");
  return (
    <Toolbar label={tt("timer.toolbar")} orientation={vertical ? "vertical" : "horizontal"} className="nook-widget-ctl w-fit shrink-0">
      {t.active && !compact && <ToolbarItem label={t.up ? tt("timer.stopKeep") : tt("timer.reset")} icon={<RotateCcw />} onClick={timer.reset} />}
      <ToolbarItem label={t.label} icon={t.running ? <Pause /> : <Play />} emphasis showLabel={!vertical && !compact} onClick={() => timer.toggle()} />
      {t.active && !compact && !t.up && <ToolbarItem label={tt("timer.skip")} icon={<SkipForward />} onClick={timer.skip} />}
    </Toolbar>
  );
}

/* ================= clock ================= */

/** An analog face: ticks, hands, the second hand in the tint; a ring of what's left when a timer runs. */
function AnalogFace({ now, size, seconds, progress }: { now: number; size: number; seconds: boolean; progress: number | null }) {
  const tt = useTranslations("widgets");
  const d = new Date(now);
  const h = (d.getHours() % 12) + d.getMinutes() / 60;
  const m = d.getMinutes() + d.getSeconds() / 60;
  const s = d.getSeconds();
  const c = size / 2;
  const hand = (deg: number, len: number, w: number, color: string) => (
    <line x1={c} y1={c} x2={c + len * Math.sin((deg * Math.PI) / 180)} y2={c - len * Math.cos((deg * Math.PI) / 180)} stroke={color} strokeWidth={w} strokeLinecap="round" />
  );
  const face = (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={tt("clock.faceLabel", { h: d.getHours(), m: d.getMinutes() })} suppressHydrationWarning>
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
    <Ring value={progress} size={size + 12} stroke={4} label={tt("timer.progress")}>
      {face}
    </Ring>
  );
}

export function ClockBody({ size, opts }: BodyProps) {
  const tt = useTranslations("widgets");
  const now = useNow();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const font = useClockFont();
  const t = useTimerView();
  const analog = opts.style === "analog";
  const seconds = opts.seconds === "on";
  const showDate = opts.date !== "off";
  const d = new Date(now);
  const { time, ampm } = formatClock(d, hour12);
  const big = t.active ? t.text : seconds ? `${time}:${String(d.getSeconds()).padStart(2, "0")}` : time;
  // running: what's running; between phases: what comes next; otherwise just the day
  const phase = t.phaseName;
  const caption = t.active
    ? t.running
      ? tt("clock.running", { phase })
      : tt("clock.paused", { phase })
    : t.phase !== "focus"
      ? tt("clock.next", { phase: phase.toLowerCase() })
      : tt("clock.dayCaption", { w: tt(`week.${WEEK_KEYS[d.getDay()]}`) });
  const digits = (cls: string) => (
    <Hero className={cn(font, cls)}>
      {big}
      {!t.active && ampm && <span className="ml-1 text-[.32em] font-medium">{ampm}</span>}
    </Hero>
  );
  const sub = t.active
    ? t.up
      ? tt("timer.focusedSoFar", { time: t.text })
      : t.phase === "focus"
        ? tt("clock.endsAt", { time: hhmm(now + t.remaining, hour12) })
        : tt("clock.backAt", { time: hhmm(now + t.remaining, hour12) })
    : dateText(d);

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
          <Meta>{t.active ? sub : tt("clock.shortDate", { m: d.getMonth() + 1, d: d.getDate() })}</Meta>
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
  const tt = useTranslations("widgets");
  const t = useTimerView();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const now = useNow(1000);
  const task = useLiveQuery(() => (t.taskId ? getDb().tasks.get(t.taskId) : undefined), [t.taskId]);
  const left = t.active || t.up ? t.text : formatMs(t.total);
  const dots = (
    <span className="flex items-center gap-1" aria-label={tt("focus.rounds", { round: t.round, per: t.per })}>
      {Array.from({ length: t.per }, (_, i) => (
        <span key={i} className="size-1.5 rounded-full" style={{ background: i < t.round ? TINT : "color-mix(in srgb, currentColor 22%, transparent)" }} />
      ))}
    </span>
  );
  const what = task?.title ?? (t.phase === "focus" ? tt("focus.noTask") : tt("focus.rest"));

  if (size === "s")
    return (
      <div className="grid h-full place-items-center">
        <Ring value={t.active ? t.progress : 0} size={112} stroke={8} label={tt("timer.progress")}>
          <Hero className="text-[26px]">{left}</Hero>
          <span className="mt-1 text-[11px] text-muted-foreground">{t.phaseName}</span>
          <IconButton label={t.label} icon={t.running ? <Pause /> : <Play />} onClick={() => timer.toggle()} className="nook-widget-ctl mt-0.5 size-7 [&_svg]:size-3.5" />
        </Ring>
      </div>
    );
  if (size === "m")
    return (
      <div className="flex h-full items-center gap-4">
        <Ring value={t.active ? t.progress : 0} size={112} stroke={8} label={tt("timer.progress")}>
          <Hero className="text-[24px]">{left}</Hero>
          <span className="mt-1 text-[11px] text-muted-foreground">{t.phaseName}</span>
        </Ring>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 self-stretch">
          <Caption icon={Timer}>{tt("focus.title")}</Caption>
          <p className="line-clamp-2 text-sm font-medium">{what}</p>
          {dots}
          {t.active && <Meta>{t.phase === "focus" ? tt("clock.endsAt", { time: hhmm(now + t.remaining, hour12) }) : tt("clock.backAt", { time: hhmm(now + t.remaining, hour12) })}</Meta>}
          <div className="mt-auto">
            <TimerControls compact />
          </div>
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <Caption icon={Timer}>{tt("focus.titleRound", { round: t.round })}</Caption>
      <Ring value={t.active ? t.progress : 0} size={180} stroke={11} label={tt("timer.progress")}>
        <Hero className="text-[44px]">{left}</Hero>
        <span className="mt-1 text-xs text-muted-foreground">{t.phaseName}</span>
      </Ring>
      <p className="line-clamp-1 max-w-full text-sm font-medium">{what}</p>
      <TimerControls />
    </div>
  );
}

/* ================= countdown ================= */

export function CountdownBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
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
        <Caption icon={Timer}>{tt("countdown.title")}</Caption>
        {size === "s" ? (
          <p className="mt-1 text-sm text-foreground/85">{tt("countdown.hint")}</p>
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
              placeholder={tt("countdown.custom")}
              aria-label={tt("countdown.customLabel")}
              className="h-8 w-28 text-sm"
            />
            <Button type="submit" size="sm" variant="secondary" className="h-8" disabled={!(mins > 0 && mins <= 600)}>
              <Play className="size-3.5" />
              {tt("countdown.start")}
            </Button>
          </form>
        )}
        <div className={cn("nook-widget-ctl mt-auto grid gap-1.5", size === "s" ? "grid-cols-2" : "grid-cols-6")}>
          {presets.map((m) => (
            <Button key={m} size="sm" variant="secondary" className="h-8 px-0 tabular-nums" onClick={() => s.startCountdown(m)} aria-label={tt("countdown.preset", { m })}>
              {m}
              <span className="text-[10px] text-muted-foreground">{tt("countdown.minute")}</span>
            </Button>
          ))}
        </div>
      </div>
    );
  }
  const progress = c.total > 0 ? 1 - left / c.total : 0;
  const controls = (
    <div className="nook-widget-ctl flex items-center gap-1">
      <IconButton
        label={running ? tt("countdown.pause") : tt("countdown.resume")}
        icon={running ? <Pause /> : <Play />}
        onClick={running ? s.pauseCountdown : s.resumeCountdown}
        className="size-8 [&_svg]:size-4"
      />
      {size !== "s" && (
        <Button size="sm" variant="ghost" className="h-8 px-2 text-xs tabular-nums" onClick={() => s.extendCountdown(1)} aria-label={tt("countdown.plusLabel")}>
          {tt("countdown.plus")}
        </Button>
      )}
      <IconButton label={tt("countdown.cancel")} icon={<X />} onClick={s.clearCountdown} className="size-8 [&_svg]:size-4" />
    </div>
  );
  if (size === "s")
    return (
      <div className="grid h-full place-items-center">
        <Ring value={progress} size={112} stroke={8} label={tt("countdown.progress")}>
          <Hero className="text-[26px]">{formatMs(left)}</Hero>
          <div className="mt-1 scale-90">{controls}</div>
        </Ring>
      </div>
    );
  return (
    <div className="flex h-full items-center gap-4">
      <Ring value={progress} size={112} stroke={8} label={tt("countdown.progress")}>
        <Timer className="size-6" style={{ color: TINT }} aria-hidden />
      </Ring>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Caption icon={Timer}>{running ? tt("countdown.running") : tt("countdown.paused")}</Caption>
        <Hero className="text-[44px]">{formatMs(left)}</Hero>
        <Meta>
          {running && c.endsAt ? tt("countdown.ringsAt", { time: hhmm(c.endsAt, hour12) }) : ""}
          {tt("countdown.lengthOf", { n: String(Math.round(c.total / 60_000)) })}
        </Meta>
        {controls}
      </div>
    </div>
  );
}

/* ================= alarms ================= */

export function AlarmBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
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
        <Caption icon={AlarmClock}>{tt("alarm.title")}</Caption>
        <Empty
          icon={AlarmClock}
          compact={size === "s"}
          action={
            <Button size="sm" variant="secondary" onClick={settings}>
              <Plus className="size-4" />
              {tt("alarm.set")}
            </Button>
          }
        >
          {size === "s" ? tt("alarm.none") : tt("alarm.noneHint")}
        </Empty>
      </div>
    );
  const head = next ? (
    <>
      <Hero className={size === "s" ? "text-[38px]" : "text-[44px]"}>{hhmm(next.at, hour12)}</Hero>
      <p className="mt-1 truncate text-sm">{next.a.label || (next.a.kind === "alarm" ? tt("alarm.alarmName") : tt("alarm.reminderName"))}</p>
      <Meta>{describeNext(next.at, now, (d) => hhmm(d.getTime(), hour12))}</Meta>
    </>
  ) : (
    <p className="mt-2 text-sm text-muted-foreground">{tt("alarm.allOff")}</p>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={AlarmClock}>{next?.a.kind === "reminder" ? tt("alarm.nextReminder") : tt("alarm.nextAlarm")}</Caption>
        <div className="mt-auto">{head}</div>
      </div>
    );
  // medium: the next one, and every alarm with its switch (iOS)
  return (
    <div className="grid h-full grid-cols-[1fr_1.15fr] gap-4">
      <div className="flex min-w-0 flex-col">
        <Caption icon={AlarmClock}>{next?.a.kind === "reminder" ? tt("alarm.nextReminder") : tt("alarm.nextAlarm")}</Caption>
        <div className="mt-auto">{head}</div>
      </div>
      <ul className="nook-widget-ctl flex min-w-0 flex-col justify-center gap-1.5">
        {list.slice(0, 4).map((a) => (
          <li key={a.id} className="flex items-center gap-2">
            <span className={cn("min-w-0 flex-1 truncate text-sm tabular-nums", !a.on && "text-muted-foreground")}>
              {hhmm(new Date().setHours(Number(a.time.slice(0, 2)), Number(a.time.slice(3, 5)), 0, 0), hour12)}
              <span className="ml-1.5 text-xs text-muted-foreground">{a.label}</span>
            </span>
            <Switch
              label={a.on ? tt("alarm.switchOn", { name: a.label || tt("alarm.alarmName") }) : tt("alarm.switchOff", { name: a.label || tt("alarm.alarmName") })}
              checked={a.on}
              onCheckedChange={(v) => update(a.id, { on: v })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ================= world clock ================= */

/** every city you can pick for a slot (widget options c1–c4) */
type CityId =
  | "tokyo"
  | "seoul"
  | "shanghai"
  | "hongkong"
  | "singapore"
  | "bangkok"
  | "delhi"
  | "dubai"
  | "sydney"
  | "melbourne"
  | "auckland"
  | "london"
  | "paris"
  | "berlin"
  | "amsterdam"
  | "moscow"
  | "newyork"
  | "toronto"
  | "chicago"
  | "losangeles"
  | "vancouver"
  | "saopaulo"
  | "honolulu"
  | "taipei"
  | "macau"
  | "kualalumpur"
  | "manila"
  | "denver"
  | "zhongli";
/** every city you can pick for a slot (the names are in the catalogue: cities.<id>) */
const CITIES: { id: CityId; tz: string }[] = [
  { id: "tokyo", tz: "Asia/Tokyo" },
  { id: "seoul", tz: "Asia/Seoul" },
  { id: "shanghai", tz: "Asia/Shanghai" },
  { id: "hongkong", tz: "Asia/Hong_Kong" },
  { id: "singapore", tz: "Asia/Singapore" },
  { id: "bangkok", tz: "Asia/Bangkok" },
  { id: "delhi", tz: "Asia/Kolkata" },
  { id: "dubai", tz: "Asia/Dubai" },
  { id: "sydney", tz: "Australia/Sydney" },
  { id: "melbourne", tz: "Australia/Melbourne" },
  { id: "auckland", tz: "Pacific/Auckland" },
  { id: "london", tz: "Europe/London" },
  { id: "paris", tz: "Europe/Paris" },
  { id: "berlin", tz: "Europe/Berlin" },
  { id: "amsterdam", tz: "Europe/Amsterdam" },
  { id: "moscow", tz: "Europe/Moscow" },
  { id: "newyork", tz: "America/New_York" },
  { id: "toronto", tz: "America/Toronto" },
  { id: "chicago", tz: "America/Chicago" },
  { id: "losangeles", tz: "America/Los_Angeles" },
  { id: "vancouver", tz: "America/Vancouver" },
  { id: "saopaulo", tz: "America/Sao_Paulo" },
  { id: "honolulu", tz: "Pacific/Honolulu" },
];
export const CITY_CHOICES = CITIES.map((c) => ({ value: c.tz, label: (t: WT) => t(`cities.${c.id}`) }));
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
  return { h, m, label, dayOffset: diff, offset: off, night: h < 6 || h >= 19 };
}

const dayWord = (tt: WT, diff: number) => (diff === 0 ? tt("world.today") : diff > 0 ? tt("world.tomorrow") : tt("world.yesterday"));
const offsetWord = (tt: WT, off: number) => tt("world.offset", { off: `${off >= 0 ? "+" : ""}${off}` });

export function WorldClockBody({ size, opts }: BodyProps) {
  const tt = useTranslations("widgets");
  const now = useNow(30_000);
  const hour12 = useRoomPrefs((s) => s.hour12);
  // each slot is its own option (c1–c4, 編輯小工具)
  const cities = [1, 2, 3, 4].map((i) => CITIES.find((c) => c.tz === (opts[`c${i}`] ?? CITY_DEFAULT_TZ[i - 1])) ?? CITIES[0]);
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Globe}>{tt("world.title")}</Caption>
        <ul className="mt-auto flex flex-col gap-2">
          {cities.slice(0, 2).map((c) => {
            const t = cityTime(now, c.tz, hour12);
            return (
              <li key={c.tz}>
                <p className="text-xs text-muted-foreground">{tt("world.cityDay", { city: tt(`cities.${c.id}`), day: dayWord(tt, t.dayOffset) })}</p>
                <Hero className="text-[24px]">{t.label}</Hero>
              </li>
            );
          })}
        </ul>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <Caption icon={Globe}>{tt("world.title")}</Caption>
      <ul className="mt-auto grid grid-cols-4 gap-2">
        {cities.map((c) => {
          const t = cityTime(now, c.tz, hour12);
          return (
            <li key={c.tz} className="flex flex-col items-center gap-1.5 text-center">
              <span className={cn("rounded-full p-0.5", t.night ? "bg-foreground/10 text-foreground" : "bg-white text-neutral-900")}>
                <AnalogFace now={new Date(new Date(now).setHours(t.h, t.m, 0, 0)).getTime()} size={size === "l" ? 64 : 52} seconds={false} progress={null} />
              </span>
              <span className="text-xs font-medium">{tt(`cities.${c.id}`)}</span>
              <span className="text-[10px] text-muted-foreground tabular-nums">
                {dayWord(tt, t.dayOffset)} {offsetWord(tt, t.offset)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ================= calendar ================= */

/** "Today" · "Tomorrow" · "12/24 Thu" */
function dayName(tt: WT, day: string, today: string) {
  if (day === today) return tt("calendar.today");
  if (day === calendarDay.addDays(today, 1)) return tt("calendar.tomorrow");
  const d = calendarDay.parse(day);
  return tt("calendar.dateWeek", { m: d.getMonth() + 1, d: d.getDate(), w: tt(`week.${WEEK_KEYS[d.getDay()]}`) });
}

/** One line of the agenda: a coloured bar, the time (or 全天), what it is. */
function AgendaRow({ item, showDay, today, tt }: { item: AgendaItem; showDay?: boolean; today: string; tt: WT }) {
  return (
    <li className="flex min-w-0 items-center gap-2 text-xs">
      <span className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: item.color }} aria-hidden />
      <span className={cn("shrink-0 whitespace-nowrap text-muted-foreground tabular-nums", showDay ? "min-w-[4.25rem]" : "w-[3.25rem]")}>
        {showDay ? dayName(tt, item.day, today) : item.time || tt("calendar.allDay")}
      </span>
      <span className={cn("min-w-0 flex-1 truncate", item.done && "text-muted-foreground line-through")}>{item.title}</span>
      {item.kind === "exam" && (
        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[10px]">
          {tt("calendar.exam")}
        </Badge>
      )}
      {showDay && item.time && <span className="shrink-0 text-muted-foreground tabular-nums">{item.time}</span>}
    </li>
  );
}

export function CalendarBody({ size, opts }: BodyProps) {
  const tt = useTranslations("widgets");
  const format = useFormatter();
  const isEn = useLocale() === "en";
  /** a month as the calendar header wants it: 3 月 in Chinese, March in English */
  const monthArg = (m: number) => (isEn ? format.dateTime(new Date(2000, m - 1, 1), { month: "long" }) : String(m));
  const calLabels = {
    previous: tt("calendar.prevMonth"),
    next: tt("calendar.nextMonth"),
    today: tt("calendar.today"),
    grid: tt("calendar.grid"),
    day: (d: string, n: number) => (n ? tt("calendar.dayCount", { m: Number(d.slice(5, 7)), d: Number(d.slice(8)), n }) : tt("calendar.day", { m: Number(d.slice(5, 7)), d: Number(d.slice(8)) })),
  };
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
        <p className="text-xs font-semibold text-primary">{tt("clock.dayCaption", { w: tt(`week.${WEEK_KEYS[d.getDay()]}`) })}</p>
        <Hero className="text-[52px]">{d.getDate()}</Hero>
        {next ? (
          <div className="mt-auto min-w-0">
            <Meta>{next.day === today ? (next.time ? next.time : tt("calendar.today")) : dayName(tt, next.day, today)}</Meta>
            <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
              <span className="h-3 w-1 shrink-0 rounded-full" style={{ background: next.color }} aria-hidden />
              <span className="truncate">{next.title}</span>
            </p>
          </div>
        ) : (
          <Meta className="mt-auto">{tt("calendar.nothingNext")}</Meta>
        )}
      </div>
    );
  }

  const list = (day: string, max: number) => {
    const items = of(day);
    const rest = day === today ? upcoming.filter((x) => x.day > today) : [];
    return (
      <div className="min-h-0 shrink overflow-hidden">
        <p className="mb-1 flex items-baseline gap-1.5 text-xs">
          <span className="font-semibold">{dayName(tt, day, today)}</span>
          <span className="text-muted-foreground">{items.length ? tt("calendar.events", { n: items.length }) : rest.length ? tt("calendar.freeNext") : tt("calendar.free")}</span>
        </p>
        <ul className="flex flex-col gap-1">
          {items.slice(0, max).map((x) => (
            <AgendaRow key={x.key} item={x} today={today} tt={tt} />
          ))}
        </ul>
        {/* nothing on the day and nothing coming: say so once, and offer the two ways to fill it */}
        {!items.length && !rest.length && max > 1 && (
          <div className="nook-widget-ctl mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={newExam}>
              <Plus className="size-4" />
              {tt("calendar.addExam")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => useRoomUi.getState().openPanel("tasks")}>
              {tt("calendar.planTask")}
            </Button>
          </div>
        )}
        {rest.length > 0 && items.length < max && (
          <>
            {items.length > 0 && <p className="mt-1.5 mb-1 text-xs font-semibold">{tt("calendar.upcoming")}</p>}
            <ul className="flex flex-col gap-1">
              {rest.slice(0, max - items.length).map((x) => (
                <AgendaRow key={x.key} item={x} showDay today={today} tt={tt} />
              ))}
            </ul>
          </>
        )}
      </div>
    );
  };

  // the grid takes whatever height the list leaves, spreading its rows, so a quiet day leaves no gap
  const calendar = (v: "month" | "week") => (
    <Calendar
      className={cn("flex shrink-0 grow flex-col [&>[role=grid]]:grow", v === "month" ? "[&>[role=grid]]:content-between" : "[&>[role=grid]]:content-evenly")}
      view={v}
      month={view}
      onMonthChange={(d) => {
        // moving month / week keeps the same day picked there (iOS)
        setView(d);
        setPicked(d);
      }}
      size={v === "week" ? "md" : "sm"}
      selected={picked}
      onSelect={(d) => {
        setPicked(d);
        setView(d);
      }}
      today={today}
      marks={marks}
      weekStartsOn={weekStartsOn}
      weekdays={WEEK_KEYS.map((k) => tt(`week.${k}`))}
      formatMonth={(y, m) => (y === new Date(now).getFullYear() ? tt("calendar.month", { m: monthArg(m) }) : tt("calendar.monthYear", { y, m: monthArg(m) }))}
      labels={v === "week" ? { ...calLabels, previous: tt("calendar.prevWeek"), next: tt("calendar.nextWeek") } : calLabels}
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
      <div className="flex min-h-0 shrink flex-col border-t border-border/60 pt-2">{list(picked, 3)}</div>
    </div>
  );
}
