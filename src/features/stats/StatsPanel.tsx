"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useLiveQuery } from "dexie-react-hooks";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { ChevronLeft, ChevronRight, Clock, Flame, ImageDown, Mountain, Sparkles, Sunrise, Target, Timer } from "lucide-react";
import { BarChart, Button, DonutChart, Heatmap, IconButton, NumberInput, Progress, SegmentedSelect, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from "@yuhuanowo/yunui";
import { useRoomPrefs } from "@/features/room/store";
import { useTodayFocus } from "./today";
import { DayRecords } from "./DayRecords";
import { useBridge } from "@/engines/bridge/store";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { IconTile, StatCard } from "@yuhuanowo/yunui/patterns";
import { achievements, type AchievementId } from "./achievements";
import { SubjectDot, useSubjects } from "@/features/tasks/subjects";
import { getDb, updateSubject } from "@/lib/db/local";
import { dayKey, studyDay } from "@/lib/db/types";
import { addDays, bestHour, period, bySubject, fmtMinutes, heatmap, hourBuckets, lastNDays, minutesByDay, parseDay, periodSummary, streak, subjectsIn, todayStats, type PeriodKind } from "./aggregate";

const HEAT_WEEKS = 12;
const md = (day: string) => {
  const d = parseDay(day);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

const ACHIEVEMENT_ICON: Record<AchievementId, typeof Clock> = {
  first: Sparkles,
  hours10: Clock,
  hours50: Clock,
  hours100: Clock,
  hours500: Clock,
  streak7: Flame,
  streak30: Flame,
  streak100: Flame,
  pomodoros100: Timer,
  earlyBird: Sunrise,
  marathon: Mountain,
  goal7: Target,
};

export function StatsPanel({ className }: { className?: string }) {
  const tt = useTranslations("stats");
  const weekNames = (["d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const).map((k) => tt(`week.${k}`));
  // a week runs Monday to Sunday here (as the period navigation does)
  const monFirst = [1, 2, 3, 4, 5, 6, 0].map((d) => weekNames[d]);
  const kinds = [
    { value: "week", label: tt("period.week") },
    { value: "month", label: tt("period.month") },
  ];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const today = studyDay(now);
  const since = parseDay(addDays(today, -53 * 7)).getTime();

  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [since]);
  const { byId: subjects, active: activeSubjects } = useSubjects();
  const [kind, setKind] = useState<PeriodKind>("week");
  // 0 = this week / month, -1 the one before…
  const [offset, setOffset] = useState(0);
  // the day shown in 每天的紀錄 (a bar or a calendar day picks it)
  const [day, setDay] = useState<string | null>(null);
  const goal = useRoomPrefs((s) => s.dailyGoalMin);
  // re-reads the stats when the day's turn moves (studyDay reads the setting)
  const dayStart = useRoomPrefs((s) => s.dayStartHour);
  // rest days keep a streak going (streak() reads the setting from module state, like the day's turn)
  const restDays = useRoomPrefs((s) => s.restDaysPerWeek);
  const reminderAt = useRoomPrefs((s) => s.studyReminderAt);
  const live = useTodayFocus();

  const data = useMemo(() => {
    const sessions = (rows ?? []).filter((s) => s.deletedAt == null);
    const byDay = minutesByDay(sessions);
    // today includes a focus running now, as the total above does
    if (live.minutes > (byDay.get(today) ?? 0)) byDay.set(today, live.minutes);
    const p = periodSummary(byDay, kind, today, offset);
    return {
      today: todayStats(sessions, today),
      streak: streak(byDay, today),
      period: p,
      days: p.days.map((d) => ({ day: d, minutes: byDay.get(d) ?? 0, future: d > today })),
      hours: hourBuckets(sessions, p.from, p.to),
      grid: heatmap(byDay, today, HEAT_WEEKS),
      best: bestHour(sessions),
      achievements: achievements(sessions, goal),
      // this week's minutes per subject (for each subject's weekly goal), whichever period is on show
      subjectWeek: new Map(subjectsIn(sessions, period("week", today).from, period("week", today).to).map((x) => [x.subjectId, x.minutes])),
      subjects: subjectsIn(sessions, p.from, p.to),
      total: [...byDay.values()].reduce((a, b) => a + b, 0),
      notes: sessions
        .filter((x) => x.phase === "focus" && x.note)
        .sort((a, b) => b.endedAt - a.endedAt)
        .slice(0, 6),
    };
    // dayStart: studyDay() reads the setting from module state, which lint can't see; a new hour re-splits the days
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, today, live.minutes, kind, offset, dayStart, restDays]);

  const fmt = (v: number) => fmtMinutes(v);
  const sceneId = useBridge((b) => b.sceneId);

  /** The week as a shareable picture (rendered by /api/week-card over your scene). */
  const weekCardUrl = () => {
    const week = lastNDays(minutesByDay((rows ?? []).filter((x) => x.deletedAt == null)), 7, today);
    const subs = bySubject(
      (rows ?? []).filter((x) => x.deletedAt == null),
      addDays(today, -6),
    )
      .slice(0, 3)
      .map((x) => `${(x.subjectId ? subjects.get(x.subjectId)?.name : undefined) ?? tt("unfiled")}~${Math.round(x.minutes)}`)
      .join("|");
    const q = new URLSearchParams({
      days: week.map((d) => Math.round(d.minutes)).join(","),
      end: today,
      streak: String(data.streak),
      subjects: subs,
      scene: SPRITE_SCENES.some((x) => x.id === sceneId) ? sceneId : SPRITE_SCENES[0].id,
    });
    return `/api/week-card?${q}`;
  };

  // "12/14 – 12/20" for a week, "2026 年 12 月" for a month; "這週" / "這個月" for the current one
  const periodLabel =
    offset === 0
      ? tt(`period.this.${kind}`)
      : kind === "week"
        ? `${md(data.period.from)} – ${md(data.period.to)}`
        : tt("period.monthName", { y: parseDay(data.period.from).getFullYear(), m: parseDay(data.period.from).getMonth() + 1 });
  // the month as weeks (Monday first), each a row of seven days or nulls outside the month
  const calendar = (() => {
    const out: (string | null)[][] = [];
    let week: (string | null)[] = Array((parseDay(data.period.from).getDay() + 6) % 7).fill(null);
    for (const d of data.period.days) {
      week.push(d);
      if (week.length === 7) {
        out.push(week);
        week = [];
      }
    }
    if (week.length) out.push([...week, ...Array(7 - week.length).fill(null)]);
    return out;
  })();
  const compare = (now: number, before: number) => {
    if (before <= 0) return now > 0 ? tt("period.new") : "—";
    const pct = Math.round(((now - before) / before) * 100);
    return pct === 0 ? tt("period.same") : pct > 0 ? `+${pct}%` : `${pct}%`;
  };

  return (
    <section className={cn("flex flex-col gap-7", className)} aria-label={tt("aria")}>
      <SettingsGroup title={tt("goal.group")}>
        <SettingRow
          stack={false}
          title={tt("goal.title")}
          description={
            // how far today is, under the setting it measures (its own row broke the group's dividers)
            <>
              {tt("goal.desc")}
              <span className="mt-2.5 flex items-center gap-3" aria-label={tt("goal.progressAria")} role="img">
                <span className="h-1 max-w-56 flex-1 overflow-hidden rounded-full bg-foreground/10">
                  <span className="block h-full rounded-full bg-[var(--accent-solid-strong)] transition-[width] duration-700" style={{ width: `${Math.min(100, live.progress * 100)}%` }} />
                </span>
                <span className="text-xs tabular-nums">
                  {tt("goal.progress", { done: Math.round(live.minutes), goal })}
                  {live.minutes >= goal && ` · ${tt("goal.reached")}`}
                </span>
              </span>
            </>
          }
          control={
            <NumberInput
              value={goal}
              min={10}
              max={960}
              step={10}
              onChange={(v) => useRoomPrefs.getState().set({ dailyGoalMin: Math.max(10, Math.min(960, Math.round(v))) })}
              aria-label={tt("goal.aria")}
              className="w-32"
            />
          }
        />
        <SettingRow
          stack={false}
          title={tt("reminder.title")}
          description={tt("reminder.desc")}
          control={
            <Select
              value={reminderAt ?? "off"}
              onValueChange={(v) => {
                useRoomPrefs.getState().set({ studyReminderAt: v === "off" ? null : v });
                // a notification can reach you when the page is behind others: ask now, on this choice
                if (v !== "off" && typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
              }}
            >
              <SelectTrigger className="w-32" aria-label={tt("reminder.title")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">{tt("reminder.off")}</SelectItem>
                {["18:00", "19:00", "20:00", "21:00", "22:00"].map((x) => (
                  <SelectItem key={x} value={x}>
                    {x}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        <SettingRow
          stack={false}
          title={tt("dayStart.title")}
          description={tt("dayStart.desc")}
          control={
            <Select value={String(dayStart)} onValueChange={(v) => useRoomPrefs.getState().set({ dayStartHour: Number(v) })}>
              <SelectTrigger className="w-32" aria-label={tt("dayStart.aria")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 9 }, (_, h) => (
                  <SelectItem key={h} value={String(h)}>
                    {h === 0 ? tt("dayStart.midnight") : tt("dayStart.hour", { h: String(h).padStart(2, "0") })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        <SettingRow
          stack={false}
          title={tt("rest.title")}
          description={tt("rest.desc")}
          control={
            <Select value={String(restDays)} onValueChange={(v) => useRoomPrefs.getState().set({ restDaysPerWeek: Number(v) })}>
              <SelectTrigger className="w-32" aria-label={tt("rest.title")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 1, 2, 3].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n === 0 ? tt("rest.none") : tt("rest.n", { n })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
      </SettingsGroup>
      <div className="grid grid-cols-3 gap-2 max-sm:[&_svg]:hidden">
        <StatCard compact inline icon={Clock} label={tt("todayFocus")} value={fmtMinutes(live.minutes)} />
        <StatCard compact inline icon={Timer} label={tt("todayPomodoros")} value={tt("pomodoros", { n: data.today.pomodoros })} />
        <StatCard compact inline icon={Flame} label={tt("streakDays")} value={tt("days", { n: data.streak })} tone={data.streak > 0 ? "amber" : undefined} />
      </div>

      <DayRecords today={today} day={day ?? today} onDay={setDay} />

      <SettingsGroup
        title={periodLabel}
        action={
          <span className="flex items-center gap-1">
            <SegmentedSelect
              options={kinds}
              value={kind}
              onChange={(v) => {
                setKind(v as PeriodKind);
                setOffset(0);
              }}
            />
            <IconButton label={tt(`period.prev.${kind}`)} icon={<ChevronLeft />} onClick={() => setOffset(offset - 1)} />
            <IconButton label={tt(`period.next.${kind}`)} icon={<ChevronRight />} disabled={offset >= 0} onClick={() => setOffset(offset + 1)} />
            {offset < 0 && (
              <Button size="sm" variant="ghost" onClick={() => setOffset(0)}>
                {tt(`period.current.${kind}`)}
              </Button>
            )}
          </span>
        }
      >
        <dl className="grid grid-cols-4 gap-2 pt-3 text-center max-sm:grid-cols-2">
          {[
            [tt("period.total"), fmtMinutes(data.period.minutes)],
            [tt("period.average"), fmtMinutes(data.period.average)],
            [tt("period.activeDays"), tt("period.daysOf", { n: data.period.activeDays, of: data.period.elapsed })],
            [tt(`period.vs.${kind}`), compare(data.period.minutes, data.period.previous)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-foreground/5 px-2 py-2">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="text-base font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {/* a week as bars; a month as a calendar (31 bars don't fit, and the calendar is how a month is read) */}
        {kind === "week" && (
          <div className="py-4">
            <BarChart
              ariaLabel={tt("period.chartAria", { period: periodLabel })}
              data={
                data.days.every((d) => d.minutes === 0)
                  ? []
                  : data.days.map((d) => ({
                      id: d.day,
                      label: kind === "week" ? weekNames[parseDay(d.day).getDay()] : String(parseDay(d.day).getDate()),
                      value: d.future ? -1 : Math.round(d.minutes),
                    }))
              }
              formatValue={fmt}
              unavailableLabel={tt("notYet")}
              height={160}
              emptyLabel={tt("dailyEmpty")}
              onSelect={(d) => d.id <= today && setDay(d.id)}
              // each day's bar says its minutes; "1 小時 30 分" as an axis maximum would not fit its gutter
              axis={false}
            />
          </div>
        )}
        {kind === "month" && (
          <div className="overflow-x-auto py-4">
            <Heatmap
              ariaLabel={tt("period.calendarAria", { period: periodLabel })}
              // a calendar: a row per week (its days in the month, "12/1–12/6"), a column per weekday
              rows={calendar.map((w) => {
                const days = w.filter((x): x is string => !!x);
                return days.length > 1 ? `${md(days[0])}–${md(days[days.length - 1])}` : md(days[0]);
              })}
              columns={monFirst}
              data={calendar.map((w) => w.map((x) => (x && x <= today ? Math.round(data.days.find((d) => d.day === x)?.minutes ?? 0) : null)))}
              formatValue={fmt}
              unavailableLabel={tt("period.noDay")}
              emptyLabel={tt("noRecords")}
              tone="success"
              density="compact"
              className="max-w-sm"
              onSelect={(r, c) => {
                const d = calendar[r]?.[c];
                if (d && d <= today) setDay(d);
              }}
            />
          </div>
        )}
      </SettingsGroup>

      {activeSubjects.length > 0 && (
        <SettingsGroup title={tt("subjectGoals.title")} footer={tt("subjectGoals.footer")}>
          <ul className="flex flex-col divide-y divide-border" aria-label={tt("subjectGoals.title")}>
            {activeSubjects.map((x) => {
              const done = Math.round(data.subjectWeek.get(x.id) ?? 0);
              const goalMin = x.weeklyGoalMin ?? 0;
              return (
                <li key={x.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <SubjectDot color={x.color} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate">{x.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {goalMin > 0 ? tt("subjectGoals.of", { done: fmtMinutes(done), goal: fmtMinutes(goalMin) }) : fmtMinutes(done)}
                      </span>
                    </div>
                    {goalMin > 0 && <Progress value={Math.min(100, (done / goalMin) * 100)} aria-label={tt("subjectGoals.progressAria", { name: x.name })} className="mt-1.5 h-1" />}
                  </div>
                  <NumberInput
                    value={Math.round((goalMin / 60) * 2) / 2}
                    min={0}
                    max={100}
                    step={0.5}
                    onChange={(v) => void updateSubject(x.id, { weeklyGoalMin: Math.max(0, Math.min(100, Number(v) || 0)) * 60 })}
                    aria-label={tt("subjectGoals.aria", { name: x.name })}
                    className="w-28"
                  />
                </li>
              );
            })}
          </ul>
        </SettingsGroup>
      )}

      <SettingsGroup
        title={tt("hours.title")}
        action={
          data.hours.some((h) => h > 0) ? (
            <span className="text-xs text-muted-foreground">{tt("hours.peak", { h: String(data.hours.indexOf(Math.max(...data.hours))).padStart(2, "0") })}</span>
          ) : undefined
        }
      >
        <div className="py-4">
          <BarChart
            ariaLabel={tt("hours.aria", { period: periodLabel })}
            data={data.hours.every((h) => h === 0) ? [] : data.hours.map((m, h) => ({ id: String(h), label: String(h), value: Math.round(m) }))}
            // 24 bars leave no room for "45 分" over each (YunUI thins the hour labels): just the minutes, over the
            // hours that have some
            formatValue={(v) => (v > 0 ? String(v) : "")}
            height={120}
            density="compact"
            emptyLabel={tt("hours.empty")}
          />
        </div>
      </SettingsGroup>

      <div className="grid gap-6 sm:grid-cols-2">
        <SettingsGroup title={tt("subjectsIn", { period: periodLabel })}>
          <div className="grid min-h-40 place-items-center py-4">
            {data.subjects.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tt("subjectsHint")}</p>
            ) : (
              <DonutChart
                ariaLabel={tt("subjectsAria")}
                data={data.subjects.map((x) => {
                  const subj = x.subjectId ? subjects.get(x.subjectId) : undefined;
                  return {
                    id: x.subjectId ?? "none",
                    label: subj?.name ?? tt("unfiled"),
                    value: Math.round(x.minutes),
                    color: subj?.color,
                  };
                })}
                formatValue={fmt}
                size={152}
                center={<span className="text-xs font-medium whitespace-nowrap tabular-nums">{fmtMinutes(data.subjects.reduce((a, b) => a + b.minutes, 0))}</span>}
                emptyLabel={tt("subjectsEmpty")}
              />
            )}
          </div>
        </SettingsGroup>
        <SettingsGroup title={tt("notes")}>
          {data.notes.length === 0 ? (
            <p className="grid min-h-40 place-items-center py-4 text-sm text-muted-foreground">{tt("notesHint")}</p>
          ) : (
            <ul className="flex flex-col gap-2 py-4 text-sm">
              {data.notes.map((n) => (
                <li key={n.id} className="flex gap-3">
                  <span className="w-10 shrink-0 text-xs text-muted-foreground tabular-nums">{md(dayKey(n.endedAt))}</span>
                  <span className="min-w-0">{n.note}</span>
                </li>
              ))}
            </ul>
          )}
        </SettingsGroup>
      </div>

      {data.total > 0 && (
        <SettingsGroup
          title={tt("weeks", { n: HEAT_WEEKS })}
          action={
            <span className="text-xs text-muted-foreground">
              {tt("total", { dur: fmtMinutes(data.total) })}
              {data.best && tt("bestHour", { h: String(data.best.hour).padStart(2, "0") })}
            </span>
          }
        >
          <div className="overflow-x-auto py-4">
            <Heatmap
              ariaLabel={tt("weeksAria", { n: HEAT_WEEKS })}
              rows={weekNames}
              columns={data.grid.map((w) => md(w[0].day))}
              data={weekNames.map((_, d) => data.grid.map((w) => (w[d].future ? null : Math.round(w[d].minutes))))}
              formatValue={fmt}
              // future days: YunUI's fallback read "Unavailable" in English
              unavailableLabel={tt("notYet")}
              emptyLabel={tt("noRecords")}
              tone="success"
              density="compact"
              className="max-w-md"
            />
          </div>
        </SettingsGroup>
      )}
      <SettingsGroup
        title={tt("achievements.title")}
        action={<span className="text-xs text-muted-foreground">{tt("achievements.earned", { n: data.achievements.filter((a) => a.earned).length, of: data.achievements.length })}</span>}
      >
        <ul className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-3" aria-label={tt("achievements.title")}>
          {data.achievements.map((a) => {
            const Icon = ACHIEVEMENT_ICON[a.id];
            return (
              <li
                key={a.id}
                className={cn("flex items-center gap-2.5 rounded-xl bg-foreground/5 px-2.5 py-2", !a.earned && "opacity-60")}
                aria-label={tt("achievements.aria", { name: tt(`achievements.${a.id}`), state: a.earned ? tt("achievements.done") : tt("achievements.progress", { have: a.have, need: a.need }) })}
              >
                <IconTile size={32} className={a.earned ? "text-(--warning-solid-strong)" : "text-muted-foreground"}>
                  <Icon />
                </IconTile>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{tt(`achievements.${a.id}`)}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{a.earned ? tt(`achievements.${a.id}Desc`) : tt("achievements.progress", { have: a.have, need: a.need })}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </SettingsGroup>
      <SettingsGroup title={tt("share")}>
        <SettingRow
          stack={false}
          title={tt("shareTitle")}
          description={tt("shareDesc")}
          control={
            <Button variant="secondary" size="sm" asChild>
              <a href={weekCardUrl()} target="_blank" rel="noreferrer" download={`nook-week-${today}.png`}>
                <ImageDown className="size-4" />
                {tt("download")}
              </a>
            </Button>
          }
        />
      </SettingsGroup>
    </section>
  );
}
