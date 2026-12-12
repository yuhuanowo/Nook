"use client";

/** More widgets: to-dos, subjects, scenes, sun & moon, a day to count to, habits, flash cards, what you finished, friends. */
import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import * as SunCalc from "suncalc";
import {
  CalendarHeart,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Image as ImageIcon,
  Layers,
  ListTodo,
  Moon,
  NotebookPen,
  PieChart,
  Plus,
  Repeat,
  Sunrise,
  Sunset,
  Trophy,
  X,
  Volume2,
} from "lucide-react";
import { speak } from "@/lib/speech/speak";
import { Avatar, AvatarFallback, AvatarImage, Button, Checkbox, DonutChart, IconButton, Input, Progress, cn } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { defaultLocation } from "@/engines/bridge/derive";
import { SPRITE_SCENES, allSceneIds, sceneName } from "@/engines/scene/sprite/scenes";
import { GRADIENTS, GRADIENT_PREFIX } from "@/engines/scene/gradient/presets";
import { sceneThumbStyle } from "@/features/scene/SceneThumb";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { hhmm } from "@/features/room/copy";
import { useSubjects } from "@/features/tasks/subjects";
import { bySubject } from "@/features/stats/aggregate";
import { useSocial } from "@/features/rooms/socialStore";
import { useSessionUser } from "@/lib/auth/session-client";
import { createTask, getDb, setTaskCompleted } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { useNow } from "@/lib/useNow";
import { Caption, type BodyProps } from "./parts";
import { Empty, Hero, Meta, TINT } from "./kit";
import { useWidgets, type WidgetKey } from "./store";
import { DateField } from "@/lib/DateField";
import { openLogin } from "@/features/account/LoginDialog";

/** This widget instance's own saved data (habits, cards, a date), with a setter. */
function useOwn<T>(key: WidgetKey | undefined, initial: T, sample: T): [T, (v: T) => void] {
  const v = useWidgets((s) => (key ? (s.data[key] as T | undefined) : undefined));
  // no key = the gallery's preview: show what it looks like in use, not an empty form
  if (!key) return [sample, () => {}];
  return [v ?? initial, (next: T) => useWidgets.getState().setData(key, next)];
}

const dur = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r} 分`;
  return r % 60 ? `${Math.floor(r / 60)} 小時 ${r % 60} 分` : `${r / 60} 小時`;
};

/* ================= to-do list ================= */

export function TodoBody({ size }: BodyProps) {
  const today = dayKey(useNow(60_000));
  const rows = useLiveQuery(() => getDb().tasks.toArray(), []);
  const [draft, setDraft] = useState("");
  const [showDone, setShowDone] = useState(false);
  // today's first, then the undated to-do list (待辦)
  const list = useMemo(() => {
    const live = (rows ?? []).filter((t) => !t.deletedAt && (t.day === today || t.day === null || (t.day! < today && !t.completedAt)));
    return live.sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt) || (a.day === today ? 0 : 1) - (b.day === today ? 0 : 1) || a.order - b.order);
  }, [rows, today]);
  const open = list.filter((t) => !t.completedAt);
  const shown = showDone ? list : open;
  const max = size === "l" ? 8 : 2;
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const t = draft.trim();
    if (!t) return;
    void createTask({ title: t, day: today });
    setDraft("");
  };
  return (
    <div className="flex h-full flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Caption icon={ListTodo}>待辦</Caption>
        {size !== "s" && list.length > open.length && (
          <Button size="sm" variant="ghost" className="nook-widget-ctl -my-1 -mr-2 h-6 px-2 text-[11px] font-normal" onClick={() => setShowDone(!showDone)}>
            {showDone ? "藏起做完的" : `做完 ${list.length - open.length}`}
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <Empty icon={CircleCheck} detail={size === "s" ? undefined : "在下面加一項，或到任務面板排日期。"}>
          {list.length ? "都做完了" : "沒有待辦"}
        </Empty>
      ) : (
        <ul className="-mx-1 flex min-h-0 flex-col overflow-hidden">
          {shown.slice(0, max).map((t) => (
            <li key={t.id} className="flex items-center gap-2 rounded-lg px-1 py-1">
              <Checkbox aria-label={`${t.completedAt ? "還沒做完" : "做完了"}「${t.title}」`} checked={!!t.completedAt} onCheckedChange={(v) => void setTaskCompleted(t.id, v)} />
              <span className={cn("min-w-0 flex-1 truncate text-sm", t.completedAt && "text-muted-foreground line-through")}>{t.title}</span>
              {t.day && t.day < today && <span className="shrink-0 text-[10px] text-muted-foreground">之前</span>}
            </li>
          ))}
          {shown.length > max && <li className="px-1 text-xs text-muted-foreground">還有 {shown.length - max} 項</li>}
        </ul>
      )}
      {size !== "s" && (
        <form className="nook-widget-ctl mt-auto flex gap-1.5" onSubmit={add}>
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="加一項今天要做的" aria-label="新增待辦" className="h-8 text-sm" />
          <IconButton type="submit" label="加入" icon={<Plus />} disabled={!draft.trim()} className="size-8 shrink-0" />
        </form>
      )}
    </div>
  );
}

/* ================= subjects ================= */

/** time with no subject: a quiet grey, never the accent (it would read as a subject) */
const NONE = "color-mix(in srgb, currentColor 30%, transparent)";

export function SubjectsBody({ size, opts }: BodyProps) {
  const now = useNow(60_000);
  const days = opts.range === "month" ? 30 : 7;
  const since = now - days * 86_400_000;
  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [Math.floor(since / 3_600_000)]);
  const { byId } = useSubjects();
  const data = useMemo(() => {
    const live = (rows ?? []).filter((x) => x.deletedAt == null);
    return bySubject(live, dayKey(since)).map((x) => {
      const s = x.subjectId ? byId.get(x.subjectId) : undefined;
      return { id: x.subjectId ?? "none", label: s?.name ?? "沒分科目", value: Math.round(x.minutes), color: s?.color ?? NONE };
    });
  }, [rows, byId, since]);
  const total = data.reduce((n, x) => n + x.value, 0);
  const title = days === 7 ? "這 7 天的科目" : "這 30 天的科目";
  if (!data.length)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={PieChart}>{title}</Caption>
        <Empty icon={PieChart} detail={size === "s" ? undefined : "專注前選任務或科目，這裡會分出各科讀了多久。"}>
          還沒有紀錄
        </Empty>
      </div>
    );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={PieChart}>{title}</Caption>
        <Hero className="mt-1 text-[22px]">{dur(total)}</Hero>
        <ul className="mt-auto flex flex-col gap-1">
          {data.slice(0, 3).map((x) => (
            <li key={x.id} className="flex items-center gap-1.5 text-xs">
              <span className="size-2 shrink-0 rounded-full" style={{ background: x.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{x.label}</span>
              <span className="text-muted-foreground tabular-nums">{Math.round((x.value / total) * 100)}%</span>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <Caption icon={PieChart}>{title}</Caption>
        <Meta>合計 {dur(total)}</Meta>
      </div>
      <DonutChart
        ariaLabel={title}
        density="compact"
        data={data.slice(0, size === "l" ? 5 : 3)}
        formatValue={(m) => dur(m)}
        size={size === "l" ? 128 : 84}
        center={<span className="text-[11px] text-muted-foreground">{data.length} 科</span>}
        className={cn("min-h-0 flex-1 content-center", size === "m" ? "flex-nowrap" : "flex-col flex-nowrap [&>ul]:w-full [&>ul]:flex-none")}
      />
    </div>
  );
}

/* ================= scenes ================= */

export function SceneBody({ size }: BodyProps) {
  const current = useBridge((s) => s.sceneId);
  // every scene in the order of the scene panel: 極簡, the pictures, the generated backdrops
  const list = allSceneIds();
  const i = Math.max(0, list.indexOf(current));
  const go = (n: number) => useBridge.getState().setScene(list[(i + n + list.length) % list.length]);
  if (size !== "l")
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between">
          <Caption icon={ImageIcon}>場景</Caption>
          <div className="nook-widget-ctl -my-1 -mr-2 flex">
            <IconButton label="上一個場景" icon={<ChevronLeft />} onClick={() => go(-1)} className="size-7 [&_svg]:size-4" />
            <IconButton label="下一個場景" icon={<ChevronRight />} onClick={() => go(1)} className="size-7 [&_svg]:size-4" />
          </div>
        </div>
        <div className="mt-2 min-h-0 flex-1 overflow-hidden rounded-xl bg-muted" style={sceneThumbStyle(current)} role="img" aria-label={sceneName(current)} />
        <p className="mt-1.5 truncate text-sm font-medium">{sceneName(current)}</p>
      </div>
    );
  // a few pictures and a few generated ones
  const picks = [...SPRITE_SCENES.slice(0, 8).map((x) => x.id), ...GRADIENTS.slice(0, 4).map((g) => GRADIENT_PREFIX + g.id)];
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between">
        <Caption icon={ImageIcon}>場景</Caption>
        <Button size="sm" variant="ghost" className="nook-widget-ctl -my-1 -mr-2 h-6 px-2 text-[11px] font-normal" onClick={() => useRoomUi.getState().openPanel("scenes")}>
          全部
        </Button>
      </div>
      <ul className="grid min-h-0 flex-1 grid-cols-4 content-start gap-1.5 overflow-hidden">
        {picks.map((id) => (
          <li key={id}>
            <Button
              variant="ghost"
              aria-pressed={id === current}
              aria-label={sceneName(id)}
              title={sceneName(id)}
              onClick={() => useBridge.getState().setScene(id)}
              className={cn("aspect-video h-auto w-full rounded-lg bg-muted p-0 ring-offset-0 hover:opacity-90", id === current && "ring-2 ring-primary")}
              style={sceneThumbStyle(id)}
            />
          </li>
        ))}
      </ul>
      <p className="truncate text-xs text-muted-foreground">現在：{sceneName(current)}</p>
    </div>
  );
}

/* ================= sun & moon ================= */

const MOON = ["新月", "眉月", "上弦月", "盈凸月", "滿月", "虧凸月", "下弦月", "殘月"];

export function SunMoonBody({ size }: BodyProps) {
  const now = useNow(60_000);
  const hour12 = useRoomPrefs((s) => s.hour12);
  const location = useBridge((s) => s.location);
  const loc = location ?? defaultLocation();
  const hour = Math.floor(now / 3_600_000);
  const sun = useMemo(() => SunCalc.getTimes(new Date(hour * 3_600_000), loc.lat, loc.lon), [hour, loc.lat, loc.lon]);
  const moon = useMemo(() => SunCalc.getMoonIllumination(new Date(hour * 3_600_000)), [hour]);
  const phase = MOON[Math.round(moon.phase * 8) % 8];
  const rise = sun.sunrise?.getTime();
  const set = sun.sunset?.getTime();
  const daylight = rise && set ? (set - rise) / 60_000 : null;
  const progress = rise && set ? Math.max(0, Math.min(1, (now - rise) / (set - rise))) : 0;
  const t = (x?: number) => (x ? hhmm(x, hour12) : "—");
  // the moon's lit part, drawn: a disc with a shadow offset by the phase
  const disc = (px: number) => {
    const lit = moon.fraction;
    const waxing = moon.phase < 0.5;
    return (
      <svg width={px} height={px} viewBox="0 0 40 40" role="img" aria-label={`${phase}，${Math.round(lit * 100)}% 被照亮`}>
        <circle cx="20" cy="20" r="18" fill="currentColor" opacity="0.15" />
        <path d={`M20 2 A18 18 0 0 ${waxing ? 1 : 0} 20 38 A${18 * Math.abs(1 - 2 * lit)} 18 0 0 ${lit > 0.5 === waxing ? 1 : 0} 20 2 Z`} fill="currentColor" opacity="0.85" />
      </svg>
    );
  };
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Sunrise}>日月</Caption>
        <div className="mt-auto flex items-center gap-2">
          {disc(36)}
          <div className="min-w-0">
            <p className="text-sm font-medium">{phase}</p>
            <Meta>{Math.round(moon.fraction * 100)}% 亮</Meta>
          </div>
        </div>
        <p className="mt-2 flex justify-between text-xs tabular-nums">
          <span className="flex items-center gap-1">
            <Sunrise className="size-3.5 text-muted-foreground" aria-hidden />
            {t(rise)}
          </span>
          <span className="flex items-center gap-1">
            <Sunset className="size-3.5 text-muted-foreground" aria-hidden />
            {t(set)}
          </span>
        </p>
      </div>
    );
  return (
    <div className="flex h-full flex-col gap-2">
      <Caption icon={Sunrise}>日月</Caption>
      {/* the sun's arc across the day, and where it is now */}
      <div className={cn("relative mt-1", size === "l" ? "min-h-24 flex-1" : "h-14")}>
        <svg viewBox="0 0 200 60" className="absolute inset-0 size-full" preserveAspectRatio="none" aria-hidden>
          <path d="M4 56 Q100 -36 196 56" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" strokeDasharray="4 4" />
        </svg>
        {now > (rise ?? 0) && now < (set ?? 0) && (
          <span
            className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${2 + progress * 96}%`, top: `${93 - Math.sin(progress * Math.PI) * 78}%`, background: TINT, boxShadow: `0 0 12px ${TINT}` }}
            aria-hidden
          />
        )}
      </div>
      <div className="flex justify-between text-sm tabular-nums">
        <span className="flex items-center gap-1.5">
          <Sunrise className="size-4 text-muted-foreground" aria-hidden />
          {t(rise)}
        </span>
        <span className="text-xs text-muted-foreground">{daylight ? `白天 ${dur(daylight)}` : ""}</span>
        <span className="flex items-center gap-1.5">
          <Sunset className="size-4 text-muted-foreground" aria-hidden />
          {t(set)}
        </span>
      </div>
      <div className="mt-auto flex items-center gap-3 border-t border-border/60 pt-2">
        {disc(size === "l" ? 48 : 32)}
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-sm font-medium">
            <Moon className="size-3.5 text-muted-foreground" aria-hidden />
            {phase}
          </p>
          <Meta>{Math.round(moon.fraction * 100)}% 被照亮</Meta>
        </div>
      </div>
    </div>
  );
}

/* ================= a day to count to ================= */

const SAMPLE_DAY = { name: "寒假", day: dayKey(Date.now() + 40 * 86_400_000) };

export function DayCountBody({ size, wkey }: BodyProps) {
  const [v, setV] = useOwn<{ name: string; day: string } | null>(wkey, null, SAMPLE_DAY);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(v?.name ?? "");
  const [day, setDay] = useState(v?.day ?? "");
  const today = dayKey(useNow(60_000));
  if (!v || edit)
    return (
      <form
        className="flex h-full flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !day) return;
          setV({ name: name.trim().slice(0, 30), day });
          setEdit(false);
        }}
      >
        <Caption icon={CalendarHeart}>倒數日</Caption>
        {/* short placeholder: the small widget is ~130 px wide ("寒假、生日、比" was cut) */}
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：寒假" aria-label="倒數什麼" className="h-8 text-sm" maxLength={30} />
        <DateField
          size="sm"
          value={day}
          onChange={setDay}
          placeholder="哪一天"
          aria-label="哪一天"
          formatValue={(d) => new Date(`${d}T00:00`).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric", weekday: "short" })}
        />
        <Button type="submit" size="sm" variant="secondary" className="mt-auto self-start" disabled={!name.trim() || !day}>
          <Check className="size-4" />
          好了
        </Button>
      </form>
    );
  const d = Math.round((new Date(v.day + "T00:00").getTime() - new Date(today + "T00:00").getTime()) / 86_400_000);
  const when = new Date(v.day + "T00:00").toLocaleDateString("zh-TW", { year: d > 300 ? "numeric" : undefined, month: "numeric", day: "numeric", weekday: "short" });
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between">
        <Caption icon={CalendarHeart}>{d >= 0 ? "倒數日" : "已經過了"}</Caption>
        <Button size="sm" variant="ghost" className="nook-widget-ctl -my-1 -mr-2 h-6 px-2 text-[11px] font-normal" onClick={() => setEdit(true)}>
          改
        </Button>
      </div>
      {size === "s" ? (
        <>
          <p className="mt-1 truncate text-sm font-semibold">{v.name}</p>
          <div className="mt-auto flex items-baseline gap-1">
            <Hero className="text-[44px] leading-none">{d === 0 ? "今天" : Math.abs(d)}</Hero>
            {d !== 0 && <span className="text-sm text-muted-foreground">天</span>}
          </div>
          <Meta className="mt-1">{when}</Meta>
        </>
      ) : (
        <div className="flex min-h-0 flex-1 items-center gap-4">
          <div className="flex items-baseline gap-1">
            <Hero className="text-[64px] leading-none">{d === 0 ? "今天" : Math.abs(d)}</Hero>
            {d !== 0 && <span className="text-base text-muted-foreground">天</span>}
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">{v.name}</p>
            <Meta>{when}</Meta>
            {Math.abs(d) >= 7 && <Meta>{`${Math.floor(Math.abs(d) / 7)} 週${Math.abs(d) % 7 ? ` ${Math.abs(d) % 7} 天` : ""}`}</Meta>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ================= habits ================= */

interface Habit {
  id: string;
  name: string;
  /** days done, "YYYY-MM-DD" */
  done: string[];
}

const ago = (n: number) => dayKey(Date.now() - n * 86_400_000);
const SAMPLE_HABITS: Habit[] = [
  { id: "a", name: "喝 2000cc 水", done: [ago(0), ago(1), ago(2), ago(4)] },
  { id: "b", name: "背 20 個單字", done: [ago(1), ago(2), ago(3)] },
  { id: "c", name: "運動 20 分鐘", done: [ago(0), ago(3)] },
];

export function HabitsBody({ size, wkey }: BodyProps) {
  const [habits, setHabits] = useOwn<Habit[]>(wkey, [], SAMPLE_HABITS);
  const [draft, setDraft] = useState("");
  const now = useNow(60_000);
  const today = dayKey(now);
  const week = Array.from({ length: 7 }, (_, i) => dayKey(now - (6 - i) * 86_400_000));
  const streakOf = (h: Habit) => {
    let n = 0;
    for (let d = h.done.includes(today) ? today : dayKey(now - 86_400_000); h.done.includes(d); d = dayKey(new Date(d + "T12:00").getTime() - 86_400_000)) n++;
    return n;
  };
  const toggle = (h: Habit, day: string) => setHabits(habits.map((x) => (x.id === h.id ? { ...x, done: x.done.includes(day) ? x.done.filter((d) => d !== day) : [...x.done, day].slice(-120) } : x)));
  const done = habits.filter((h) => h.done.includes(today)).length;
  return (
    <div className="flex h-full flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Caption icon={Repeat}>習慣</Caption>
        {habits.length > 0 && (
          <Meta>
            今天 {done}/{habits.length}
          </Meta>
        )}
      </div>
      {habits.length === 0 && size === "s" ? (
        <Empty icon={Repeat}>加一個每天的小習慣</Empty>
      ) : (
        <ul className={cn("flex min-h-0 flex-col overflow-hidden", size === "l" ? "gap-2" : "gap-1")}>
          {size === "l" && habits.length > 0 && (
            <li className="grid grid-cols-7 gap-1 pr-0.5 pl-6 text-center text-[10px] text-muted-foreground" aria-hidden>
              {week.map((d) => (
                <span key={d}>{d === today ? "今天" : "日一二三四五六"[new Date(d + "T12:00").getDay()]}</span>
              ))}
            </li>
          )}
          {habits.slice(0, size === "l" ? 5 : size === "m" ? 2 : 3).map((h) => (
            <li key={h.id} className={cn("group/h flex items-center gap-2", size === "l" && "flex-wrap gap-y-1")}>
              <Checkbox aria-label={`今天「${h.name}」`} checked={h.done.includes(today)} onCheckedChange={() => toggle(h, today)} />
              <span className="min-w-0 flex-1 truncate text-sm">{h.name}</span>
              {size === "m" && (
                <span className="flex gap-0.5" aria-label={`連續 ${streakOf(h)} 天`}>
                  {week.map((d) => (
                    <span key={d} className="size-2 rounded-full" style={{ background: h.done.includes(d) ? TINT : "color-mix(in srgb, currentColor 15%, transparent)" }} title={d} />
                  ))}
                </span>
              )}

              <span className="w-7 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">{streakOf(h) > 0 ? `${streakOf(h)}天` : ""}</span>
              {size === "l" && (
                <IconButton
                  label={`刪掉「${h.name}」`}
                  icon={<X />}
                  onClick={() => setHabits(habits.filter((x) => x.id !== h.id))}
                  className="size-6 opacity-0 group-hover/h:opacity-100 focus-visible:opacity-100 [&_svg]:size-3.5"
                />
              )}
              {/* large: the week is tappable — forgot to tick yesterday? fix it here */}
              {size === "l" && (
                <span className="grid basis-full grid-cols-7 gap-1 pr-0.5 pl-6">
                  {week.map((d) => {
                    const on = h.done.includes(d);
                    const name = d === today ? "今天" : `週${"日一二三四五六"[new Date(d + "T12:00").getDay()]}`;
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        aria-label={`${name}「${h.name}」${on ? "做了" : "沒做"}`}
                        onClick={() => toggle(h, d)}
                        className={cn(
                          "h-4 rounded-[5px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          !on && "bg-foreground/10 hover:bg-foreground/20",
                          d === today && "ring-1 ring-foreground/40",
                        )}
                        style={on ? { background: TINT } : undefined}
                      />
                    );
                  })}
                </span>
              )}
            </li>
          ))}
          {habits.length === 0 && <li className="text-sm text-muted-foreground">喝水、背單字、運動…每天打勾，看得到連續幾天。</li>}
        </ul>
      )}
      {size !== "s" && habits.length < 8 && (
        <form
          className="nook-widget-ctl mt-auto flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            setHabits([...habits, { id: Math.random().toString(36).slice(2, 9), name: draft.trim().slice(0, 24), done: [] }]);
            setDraft("");
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="新的習慣" aria-label="新增習慣" className="h-8 text-sm" maxLength={24} />
          <IconButton type="submit" label="加入" icon={<Plus />} disabled={!draft.trim()} className="size-8 shrink-0" />
        </form>
      )}
    </div>
  );
}

/* ================= flash cards ================= */

interface Card {
  id: string;
  front: string;
  back: string;
  known?: boolean;
}

export function CardsBody({ size, wkey }: BodyProps) {
  const [cards, setCards] = useOwn<Card[]>(
    wkey,
    [],
    [
      { id: "a", front: "ephemeral", back: "短暫的" },
      { id: "b", front: "derivative", back: "導數" },
    ],
  );
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);
  const [adding, setAdding] = useState(false);
  const signedIn = useSessionUser((s) => !!s.user);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const left = cards.filter((c) => !c.known);
  const deck = left.length ? left : cards;
  const card = deck.length ? deck[i % deck.length] : null;
  const next = (d: number) => {
    setFlip(false);
    setI((n) => (n + d + deck.length) % Math.max(1, deck.length));
  };
  if (adding || !cards.length)
    return (
      <form
        className="flex h-full flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!front.trim() || !back.trim()) return;
          setCards([...cards, { id: Math.random().toString(36).slice(2, 9), front: front.trim(), back: back.trim() }].slice(-200));
          setFront("");
          setBack("");
          // keep adding (there's a 完成 now); a small card goes straight to the deck
          setAdding(size !== "s");
        }}
      >
        <div className="flex items-center justify-between">
          <Caption icon={Layers}>單字卡{cards.length ? ` · ${cards.length} 張` : ""}</Caption>
          {cards.length > 0 && (
            <Button size="sm" variant="ghost" className="-my-1 -mr-2 h-6 px-2 text-[11px] font-normal" onClick={() => setAdding(false)}>
              完成
            </Button>
          )}
        </div>
        <Input value={front} onChange={(e) => setFront(e.target.value)} placeholder="正面：ephemeral" aria-label="卡片正面" className="h-8 text-sm" />
        {size !== "s" || front ? <Input value={back} onChange={(e) => setBack(e.target.value)} placeholder="背面：短暫的" aria-label="卡片背面" className="h-8 text-sm" /> : null}
        <Button type="submit" size="sm" variant="secondary" className="mt-auto self-start" disabled={!front.trim() || !back.trim()}>
          <Plus className="size-4" />
          加一張
        </Button>
      </form>
    );
  return (
    <div className="relative flex h-full flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Caption icon={Layers}>單字卡 · {left.length ? `還有 ${left.length} 張` : "全部記住了"}</Caption>
        <IconButton label="加卡片" icon={<Plus />} onClick={() => setAdding(true)} className="nook-widget-ctl -my-1 -mr-2 size-7 [&_svg]:size-4" />
      </div>
      <Button
        variant="secondary"
        onClick={() => setFlip(!flip)}
        aria-label={flip ? `背面：${card!.back}，點一下翻回正面` : `正面：${card!.front}，點一下看背面`}
        className="h-auto min-h-0 w-full flex-1 flex-col gap-1 rounded-xl px-3 py-2 text-center font-normal whitespace-normal"
      >
        <span className={cn("font-semibold break-words", size === "s" ? "text-base" : "text-xl")}>{flip ? card!.back : card!.front}</span>
        <span className="text-[10px] text-muted-foreground">{flip ? "背面" : "點一下翻面"}</span>
      </Button>
      <IconButton
        label={`唸出來：${flip ? card!.back : card!.front}`}
        icon={<Volume2 />}
        onClick={() => void speak(flip ? card!.back : card!.front, { signedIn })}
        className="nook-widget-ctl absolute top-9 right-1 size-7 [&_svg]:size-4"
      />
      <div className="nook-widget-ctl flex items-center justify-between">
        <IconButton label="上一張" icon={<ChevronLeft />} onClick={() => next(-1)} className="size-7 [&_svg]:size-4" />
        {size !== "s" && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setCards(cards.map((c) => (c.id === card!.id ? { ...c, known: !c.known } : c)));
              next(0);
            }}
          >
            <Check className="size-3.5" />
            {card!.known ? "還不熟" : "記住了"}
          </Button>
        )}
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {(i % deck.length) + 1}/{deck.length}
        </span>
        <IconButton label="下一張" icon={<ChevronRight />} onClick={() => next(1)} className="size-7 [&_svg]:size-4" />
      </div>
    </div>
  );
}

/* ================= what you finished ================= */

export function DoneBody({ size }: BodyProps) {
  const rows = useLiveQuery(() => getDb().sessions.orderBy("startedAt").reverse().limit(40).toArray(), []);
  const notes = (rows ?? []).filter((s) => !s.deletedAt && s.note?.trim());
  const hour12 = useRoomPrefs((s) => s.hour12);
  const today = dayKey(useNow(60_000));
  const when = (t: number) => (dayKey(t) === today ? hhmm(t, hour12) : new Date(t).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" }));
  return (
    <div className="flex h-full flex-col gap-1.5">
      <Caption icon={NotebookPen}>完成了什麼</Caption>
      {notes.length === 0 ? (
        <Empty icon={NotebookPen} detail={size === "s" ? undefined : "每段專注結束時寫一句，這裡會留著。"}>
          還沒寫過
        </Empty>
      ) : (
        <ul className="flex min-h-0 flex-col gap-1.5 overflow-hidden">
          {notes.slice(0, size === "l" ? 6 : size === "m" ? 3 : 2).map((s) => (
            <li key={s.id} className="flex items-baseline gap-2 text-sm">
              <span className="w-10 shrink-0 text-[11px] text-muted-foreground tabular-nums">{when(s.endedAt)}</span>
              <span className={cn("min-w-0 flex-1", size === "s" ? "truncate" : "line-clamp-2")}>{s.note}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ================= friends ================= */

export function FriendsBody({ size }: BodyProps) {
  const user = useSessionUser((s) => s.user);
  const loaded = useSessionUser((s) => s.loaded);
  const data = useSocial((s) => s.data);
  useEffect(() => {
    if (user && !data) void useSocial.getState().load();
  }, [user, data]);
  if (!loaded) return null;
  if (!user)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Trophy}>好友這週</Caption>
        <Empty
          icon={Trophy}
          detail={size === "s" ? undefined : "登入後加好友，看這週誰讀最久。"}
          action={
            <Button size="sm" variant="secondary" onClick={openLogin}>
              登入
            </Button>
          }
        >
          登入後才看得到
        </Empty>
      </div>
    );
  const rows = data
    ? [
        { id: data.me.id, name: `${data.me.name}（你）`, image: data.me.image, weekMinutes: data.me.weekMinutes, me: true },
        ...data.friends.filter((f) => f.status === "friend").map((f) => ({ ...f, me: false })),
      ].sort((a, b) => b.weekMinutes - a.weekMinutes)
    : [];
  if (data && rows.length <= 1)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Trophy}>好友這週</Caption>
        <Empty
          icon={Trophy}
          detail={size === "s" ? undefined : "把好友碼給朋友，或輸入他們的。"}
          action={
            <Button size="sm" variant="secondary" onClick={() => useRoomUi.getState().openPanel("together")}>
              加好友
            </Button>
          }
        >
          還沒有好友
        </Empty>
      </div>
    );
  const max = Math.max(1, ...rows.map((r) => r.weekMinutes));
  return (
    <div className="flex h-full flex-col gap-1.5">
      <Caption icon={Trophy}>好友這週</Caption>
      <ol className="flex min-h-0 flex-col gap-1.5 overflow-hidden">
        {rows.slice(0, size === "l" ? 7 : size === "m" ? 3 : 3).map((r, n) => (
          <li key={r.id} className="flex items-center gap-2 text-sm">
            <span className={cn("w-4 shrink-0 text-center text-xs tabular-nums", n === 0 ? "font-semibold text-primary" : "text-muted-foreground")}>{n + 1}</span>
            {size !== "s" && (
              <Avatar className="size-6">
                {r.image && <AvatarImage src={r.image} alt="" />}
                <AvatarFallback className="text-[10px]">{r.name.slice(0, 1)}</AvatarFallback>
              </Avatar>
            )}
            <span className={cn("min-w-0 flex-1 truncate", r.me && "font-medium")}>{r.name}</span>
            {size === "l" && <Progress value={(r.weekMinutes / max) * 100} label={`${r.name} 這週`} className="h-1.5 w-16 shrink-0" />}
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{dur(r.weekMinutes)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
