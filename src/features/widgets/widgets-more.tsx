"use client";

import { eventDay, useCalendarEvents } from "./useCalendarEvents";
import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import * as SunCalc from "suncalc";
import {
  AlarmClock,
  CalendarDays,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Moon,
  Music2,
  Pause,
  Play,
  Quote,
  SkipForward,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Timer,
  Users,
  Volume2,
  VolumeX,
  Waves,
  X,
} from "lucide-react";
import { Button, IconButton, cn } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { defaultLocation } from "@/engines/bridge/derive";
import type { SoundId } from "@/engines/bridge/types";
import { useMusic } from "@/engines/music";
import { MusicBars } from "@/features/music/MusicBars";
import { playback, useNowPlayingInfo } from "@/features/music/nowPlaying";
import { SOUND_META } from "@/features/mixer/sounds";
import { setSound } from "@/features/mixer/actions";
import { useAlarms } from "@/features/alarms/store";
import { useCountdownLeft } from "@/features/alarms/useCountdown";
import { describeNext, nextOccurrence } from "@/features/alarms/due";
import { formatMs } from "@/features/timer/store";
import { hhmm, quoteOfDay } from "@/features/room/copy";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useWeatherPlace } from "@/features/scene/WeatherSettings";
import { useRoomLive } from "@/features/rooms/store";
import { fmtMinutes, lastNDays, minutesByDay } from "@/features/stats/aggregate";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import { Caption, type BodyProps } from "./parts";

/* ---------------- weather ---------------- */

function sky(
  w: {
    precip: { kind: string };
    cloud: number;
    fog: number;
    isDay: boolean;
  } | null,
) {
  if (!w) return { label: "取得中", Icon: Cloud };
  if (w.precip.kind === "storm") return { label: "雷雨", Icon: CloudLightning };
  if (w.precip.kind === "snow") return { label: "下雪", Icon: Snowflake };
  if (w.precip.kind === "rain") return { label: "下雨", Icon: CloudRain };
  if (w.precip.kind === "drizzle") return { label: "毛毛雨", Icon: CloudRain };
  if (w.fog > 0.4) return { label: "有霧", Icon: CloudFog };
  if (w.cloud > 0.65) return { label: "多雲", Icon: Cloud };
  if (w.cloud > 0.25) return { label: "晴時多雲", Icon: CloudSun };
  return { label: "晴", Icon: w.isDay ? Sun : Moon };
}

export function WeatherBody({ size, opts }: BodyProps) {
  const w = useBridge((s) => s.weather);
  const location = useBridge((s) => s.location);
  const place = useWeatherPlace();
  const hour12 = useRoomPrefs((s) => s.hour12);
  const now = useNow(60_000);
  const loc = location ?? defaultLocation();
  const hour = Math.floor(now / 3_600_000);
  const times = useMemo(() => SunCalc.getTimes(new Date(hour * 3_600_000), loc.lat, loc.lon), [hour, loc.lat, loc.lon]);
  const f = opts.unit === "f";
  const temp = w ? Math.round(f ? (w.tempC * 9) / 5 + 32 : w.tempC) : null;
  const { label, Icon } = sky(w);
  const main = (
    <div className="flex h-full flex-col">
      <Caption>{place}</Caption>
      <p className="mt-1 text-[40px] leading-none font-semibold tabular-nums">{temp === null ? "—" : `${temp}°`}</p>
      <p className="mt-auto flex items-center gap-1.5 text-sm">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {label}
      </p>
    </div>
  );
  if (size === "s") return main;
  return (
    <div className="grid h-full grid-cols-2 gap-4">
      {main}
      <div className="flex flex-col justify-center gap-2 text-sm">
        <p className="flex items-center gap-2">
          <Sunrise className="size-4 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">日出</span>
          <span className="ml-auto tabular-nums">{times.sunrise ? hhmm(times.sunrise.getTime(), hour12) : "—"}</span>
        </p>
        <p className="flex items-center gap-2">
          <Sunset className="size-4 text-muted-foreground" aria-hidden />
          <span className="text-muted-foreground">日落</span>
          <span className="ml-auto tabular-nums">{times.sunset ? hhmm(times.sunset.getTime(), hour12) : "—"}</span>
        </p>
      </div>
    </div>
  );
}

/* ---------------- now playing ---------------- */

export function MusicBody({ size }: BodyProps) {
  // the same answer the players and the system's Now Playing use: Nook's music, YouTube, Spotify
  const now = useNowPlayingInfo();
  const cover = (cls: string) => (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-[var(--nook-accent)]/60 to-black/40", cls)}>
      {now?.artwork ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={now.artwork} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <Music2 className="size-5 text-white/80" aria-hidden />
      )}
      {now?.playing && (
        // a small badge in the corner, not bars across the artwork
        <span className="absolute right-1.5 bottom-1.5 h-4 w-5 rounded-md bg-black/55 px-1 py-[3px] text-white backdrop-blur-sm">
          <MusicBars count={3} playing live={now.local} />
        </span>
      )}
    </span>
  );
  if (!now)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Music2}>正在播放</Caption>
        <p className="mt-1 text-sm text-muted-foreground">沒在播放</p>
        <Button size="sm" variant="secondary" className="nook-widget-ctl mt-auto self-start" onClick={() => void useMusic.getState().play()}>
          <Play className="size-4" />
          播放
        </Button>
      </div>
    );
  const controls = (
    <div className="nook-widget-ctl flex items-center gap-1">
      <IconButton label={now.playing ? "暫停" : "播放"} icon={now.playing ? <Pause /> : <Play />} onClick={() => playback.toggle()} />
      {playback.canNext() && <IconButton label="下一首" icon={<SkipForward />} onClick={() => playback.next()} />}
    </div>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        {cover("size-14")}
        <p className="mt-2 truncate text-sm font-medium">{now.title}</p>
        <div className="-mb-1 -ml-2 mt-auto">{controls}</div>
      </div>
    );
  return (
    <div className="flex h-full items-center gap-4">
      {cover("size-[104px]")}
      <div className="flex min-w-0 flex-1 flex-col self-stretch">
        <Caption icon={Music2}>正在播放</Caption>
        <p className="mt-1 truncate text-base font-medium">{now.title}</p>
        <p className="truncate text-xs text-muted-foreground">{now.artist}</p>
        <div className="-ml-2 mt-auto">{controls}</div>
      </div>
    </div>
  );
}

/* ---------------- soundscape ---------------- */

const FAVOURITES: SoundId[] = ["rain", "fire", "cafe", "wind", "waves", "brown"];
const ALL_SOUNDS: SoundId[] = ["rain", "thunder", "fire", "wind", "stream", "waves", "birds", "crickets", "cafe", "keyboard", "pages", "white", "pink", "brown"];

export function SoundsBody({ size }: BodyProps) {
  const mix = useBridge((s) => s.mix);
  const soundOn = useBridge((s) => s.soundOn);
  const ids = size === "l" ? ALL_SOUNDS : size === "s" ? FAVOURITES.slice(0, 6) : FAVOURITES;
  const toggle = (id: SoundId) => {
    const b = useBridge.getState();
    if ((b.mix[id] ?? 0) > 0.005) {
      const { [id]: _, ...rest } = b.mix; // eslint-disable-line @typescript-eslint/no-unused-vars
      b.setMix(rest);
    } else {
      b.setVolume(id, 0.4);
      if (!b.soundOn) setSound(true);
    }
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between">
        <Caption icon={Waves}>音景</Caption>
        <IconButton
          label={soundOn ? "全部靜音" : "打開聲音"}
          icon={soundOn ? <Volume2 /> : <VolumeX />}
          onClick={() => setSound(!soundOn)}
          className="nook-widget-ctl -my-1.5 -mr-2 size-7 [&_svg]:size-3.5"
        />
      </div>
      <div className={cn("nook-widget-ctl mt-auto grid gap-1.5", size === "l" ? "grid-cols-4" : size === "s" ? "grid-cols-3" : "grid-cols-6")}>
        {ids.map((id) => {
          const meta = SOUND_META[id];
          const on = (mix[id] ?? 0) > 0.005;
          return (
            <Button
              key={id}
              size="sm"
              variant={on ? "primary" : "secondary"}
              aria-pressed={on}
              aria-label={meta.name}
              title={meta.name}
              onClick={() => toggle(id)}
              className={cn("h-auto min-h-0 flex-col gap-1 px-0 text-[11px]", size === "l" ? "py-2.5" : "aspect-square", on && !soundOn && "opacity-60")}
            >
              <meta.icon className="size-4" />
              {size === "l" && meta.name}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- countdown ---------------- */

export function CountdownBody({ size }: BodyProps) {
  const c = useAlarms((s) => s.countdown);
  const left = useCountdownLeft();
  const s = useAlarms.getState();
  const running = !!c?.endsAt;
  if (!c || (!c.endsAt && !c.left))
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Timer}>倒數</Caption>
        <p className="mt-1 text-sm text-muted-foreground">要倒數多久？</p>
        <div className={cn("nook-widget-ctl mt-auto grid gap-1.5", size === "s" ? "grid-cols-2" : "grid-cols-4")}>
          {(size === "s" ? [5, 25] : [5, 15, 25, 45]).map((m) => (
            <Button key={m} size="sm" variant="secondary" className="px-0" onClick={() => s.startCountdown(m)}>
              {m} 分
            </Button>
          ))}
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <Caption icon={Timer}>{running ? "倒數中" : "倒數暫停"}</Caption>
      <p className={cn("mt-1 leading-none font-semibold tabular-nums", size === "s" ? "text-[34px]" : "text-[44px]")}>{formatMs(left)}</p>
      <div className="nook-widget-ctl -mb-1 -ml-2 mt-auto flex items-center gap-1">
        <IconButton label={running ? "暫停倒數" : "繼續倒數"} icon={running ? <Pause /> : <Play />} onClick={running ? s.pauseCountdown : s.resumeCountdown} />
        <IconButton label="取消倒數" icon={<X />} onClick={s.clearCountdown} />
      </div>
    </div>
  );
}

/* ---------------- next alarm ---------------- */

export function AlarmBody() {
  const alarms = useAlarms((s) => s.alarms);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const now = useNow(60_000);
  const next = alarms
    .filter((a) => a.on && !a.id.startsWith("snooze-"))
    .map((a) => ({ a, at: nextOccurrence(a, now) }))
    .filter((x): x is { a: (typeof alarms)[number]; at: number } => x.at !== null)
    .sort((x, y) => x.at - y.at)[0];
  if (!next)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={AlarmClock}>鬧鐘</Caption>
        <p className="mt-1 text-sm text-muted-foreground">沒有開著的鬧鐘</p>
        <Button size="sm" variant="secondary" className="nook-widget-ctl mt-auto self-start" onClick={() => useRoomUi.getState().setSettings(true, "alarms")}>
          設定鬧鐘
        </Button>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <Caption icon={AlarmClock}>{next.a.kind === "alarm" ? "下一個鬧鐘" : "下一個提醒"}</Caption>
      <p className="mt-1 text-[34px] leading-none font-semibold tabular-nums">{hhmm(next.at, hour12)}</p>
      <p className="mt-auto truncate text-sm">{next.a.label || (next.a.kind === "alarm" ? "鬧鐘" : "提醒")}</p>
      <p className="truncate text-xs text-muted-foreground">{describeNext(next.at, now, (d) => hhmm(d.getTime(), hour12))}</p>
    </div>
  );
}

/* ---------------- this week ---------------- */

export function WeekBody({ size, opts }: BodyProps) {
  const now = useNow(60_000);
  const today = dayKey(now);
  const since = now - 8 * 86_400_000;
  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [Math.floor(since / 3_600_000)]);
  const week = useMemo(() => lastNDays(minutesByDay((rows ?? []).filter((x) => x.deletedAt == null)), 7, today), [rows, today]);
  const total = week.reduce((n, d) => n + d.minutes, 0);
  const goal = Number(opts.goal ?? "0") * 60;
  const max = Math.max(30, ...week.map((d) => d.minutes));
  const bars = (h: number) =>
    week.map((d, i) => (
      <span key={d.day} className="flex flex-1 flex-col items-center gap-1">
        <span className={cn("w-full rounded-full", i === 6 ? "bg-[var(--nook-accent)]" : "bg-muted-foreground/35")} style={{ height: `${Math.max(4, (d.minutes / max) * h)}px` }} />
        <span className="text-[10px] text-muted-foreground">{"日一二三四五六"[new Date(d.day + "T00:00").getDay()]}</span>
      </span>
    ));
  // small: the total over seven short bars
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={CalendarDays}>這 7 天</Caption>
        <p className="mt-1 text-lg leading-tight font-semibold whitespace-nowrap tabular-nums">{total > 0 ? fmtMinutes(Math.round(total)) : "還沒開始"}</p>
        <div className="mt-auto flex items-end gap-1">{bars(36)}</div>
      </div>
    );
  return (
    <div className="grid h-full grid-cols-[1fr_1.3fr] gap-4">
      <div className="flex flex-col">
        <Caption icon={CalendarDays}>這 7 天</Caption>
        <p className="mt-1 text-xl leading-tight font-semibold whitespace-nowrap tabular-nums">{total > 0 ? fmtMinutes(Math.round(total)) : "還沒開始"}</p>
        {goal > 0 && (
          <div className="mt-auto">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted-foreground/25" role="progressbar" aria-valuenow={Math.round(total)} aria-valuemax={goal} aria-label="每週目標">
              <div className="h-full rounded-full bg-[var(--nook-accent)]" style={{ width: `${Math.min(100, (total / goal) * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">目標 {goal / 60} 小時</p>
          </div>
        )}
      </div>
      <div className="flex items-end gap-1.5">{bars(72)}</div>
    </div>
  );
}

/* ---------------- calendar ---------------- */

export function CalendarBody({ size, opts }: BodyProps) {
  const now = useNow(60_000);
  const d = new Date(now);
  const monday = opts.first !== "sun";
  const exams = useLiveQuery(() => getDb().exams.toArray(), []);
  const tasks = useLiveQuery(() => getDb().tasks.toArray(), []);
  const events = useCalendarEvents();
  // up to two dots a day: an exam (accent), your own calendar's events (its colour), a task (grey)
  const marks = useMemo(() => {
    const m = new Map<string, string[]>();
    const add = (day: string, c: string) => {
      const l = m.get(day) ?? [];
      if (!l.includes(c)) l.push(c);
      m.set(day, l);
    };
    for (const e of exams ?? []) if (!e.deletedAt) add(dayKey(e.at), "var(--nook-accent)");
    for (const ev of events) add(eventDay(ev), ev.color ?? "var(--muted-foreground)");
    for (const t of tasks ?? []) if (!t.deletedAt && t.day && !t.completedAt) add(t.day, "color-mix(in srgb, var(--muted-foreground) 70%, transparent)");
    return m;
  }, [exams, tasks, events]);
  // the small one: what's next today from your calendar
  const today = dayKey(now);
  const nextToday = events.find((e) => eventDay(e) === today && (e.allDay || Number(e.end) > now));
  const week = "日一二三四五六";
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <p className="text-xs font-semibold text-[var(--nook-accent)]">週{week[d.getDay()]}</p>
        <p className="text-[52px] leading-none font-semibold tabular-nums">{d.getDate()}</p>
        {nextToday ? (
          <p className="mt-auto flex min-w-0 items-center gap-1.5 text-xs">
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: nextToday.color ?? "var(--muted-foreground)" }} aria-hidden />
            <span className="shrink-0 text-muted-foreground tabular-nums">{nextToday.allDay ? "整天" : new Date(Number(nextToday.start)).toTimeString().slice(0, 5)}</span>
            <span className="truncate">{nextToday.title}</span>
          </p>
        ) : (
          <p className="mt-auto text-sm text-muted-foreground">{d.getMonth() + 1} 月</p>
        )}
      </div>
    );
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const lead = (first.getDay() + (monday ? 6 : 0)) % 7;
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const heads = monday ? "一二三四五六日" : week;
  return (
    <div className="flex h-full flex-col">
      <p className="text-xs font-semibold text-[var(--nook-accent)]">
        {d.getFullYear()} 年 {d.getMonth() + 1} 月
      </p>
      <div className="mt-2 grid flex-1 grid-cols-7 content-start gap-y-1 text-center text-[11px] tabular-nums">
        {[...heads].map((h) => (
          <span key={h} className="text-muted-foreground">
            {h}
          </span>
        ))}
        {cells.map((n, i) => {
          if (!n) return <span key={i} />;
          const key = dayKey(new Date(d.getFullYear(), d.getMonth(), n));
          const dots = marks.get(key) ?? [];
          const isToday = n === d.getDate();
          return (
            <span key={i} className="relative flex h-6 items-center justify-center">
              <span className={cn("grid size-6 place-items-center rounded-full", isToday && "bg-[var(--nook-accent)] font-semibold text-white")}>{n}</span>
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
    </div>
  );
}

/* ---------------- quote ---------------- */

export function QuoteBody({ size }: BodyProps) {
  const now = useNow(3_600_000);
  return (
    <div className="flex h-full flex-col">
      <Caption icon={Quote}>每日一句</Caption>
      <p className={cn("mt-2 leading-relaxed", size === "s" ? "line-clamp-4 text-sm" : "line-clamp-3 text-base")}>{quoteOfDay(new Date(now))}</p>
    </div>
  );
}

/* ---------------- study together ---------------- */

export function TogetherBody({ size }: BodyProps) {
  const room = useRoomLive((s) => s.room);
  if (!room)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Users}>一起讀</Caption>
        <p className="mt-1 text-sm text-muted-foreground">還沒在房間裡</p>
        <Button size="sm" variant="secondary" className="nook-widget-ctl mt-auto self-start" onClick={() => useRoomUi.getState().openPanel("together")}>
          <Users className="size-4" />
          開一間
        </Button>
      </div>
    );
  const focusing = room.members.filter((m) => m.state === "focus").length;
  return (
    <div className="flex h-full flex-col">
      <Caption icon={Users}>房間 {room.code}</Caption>
      <p className="mt-1 text-2xl leading-tight font-semibold tabular-nums">{room.members.length} 人</p>
      <p className="text-xs text-muted-foreground">{focusing} 人專注中</p>
      {size === "m" && (
        <ul className="mt-auto flex flex-wrap gap-1">
          {room.members.slice(0, 6).map((m) => (
            <li key={m.id} className={cn("rounded-full px-2 py-0.5 text-xs", m.state === "focus" ? "bg-[var(--nook-accent)]/25" : "bg-muted")}>
              {m.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
