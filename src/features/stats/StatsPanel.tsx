"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useLiveQuery } from "dexie-react-hooks";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { Clock, Flame, ImageDown, Timer } from "lucide-react";
import { BarChart, Button, DonutChart, Heatmap, Label, SegmentedSelect, cn } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { StatCard } from "@yuhuanowo/yunui/patterns";
import { useSubjects } from "@/features/tasks/subjects";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { addDays, bestHour, bySubject, fmtMinutes, heatmap, lastNDays, minutesByDay, parseDay, streak, todayStats } from "./aggregate";

const HEAT_WEEKS = 12;
const md = (day: string) => {
  const d = parseDay(day);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export function StatsPanel({ className }: { className?: string }) {
  const tt = useTranslations("stats");
  const weekNames = (["d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const).map((k) => tt(`week.${k}`));
  const ranges = [
    { value: "7", label: tt("range7") },
    { value: "30", label: tt("range30") },
  ];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const today = dayKey(now);
  const since = parseDay(addDays(today, -53 * 7)).getTime();

  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [since]);
  const { byId: subjects } = useSubjects();
  const [range, setRange] = useState("7");

  const data = useMemo(() => {
    const sessions = (rows ?? []).filter((s) => s.deletedAt == null);
    const byDay = minutesByDay(sessions);
    const days = Number(range);
    return {
      today: todayStats(sessions, today),
      streak: streak(byDay, today),
      days: lastNDays(byDay, days, today),
      grid: heatmap(byDay, today, HEAT_WEEKS),
      best: bestHour(sessions),
      subjects: bySubject(sessions, addDays(today, -(days - 1))),
      total: [...byDay.values()].reduce((a, b) => a + b, 0),
      notes: sessions
        .filter((x) => x.phase === "focus" && x.note)
        .sort((a, b) => b.endedAt - a.endedAt)
        .slice(0, 6),
    };
  }, [rows, today, range]);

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

  return (
    <section className={cn("flex flex-col gap-7", className)} aria-label={tt("aria")}>
      <div className="grid grid-cols-3 gap-2 max-sm:[&_svg]:hidden">
        <StatCard compact inline icon={Clock} label={tt("todayFocus")} value={fmtMinutes(data.today.minutes)} />
        <StatCard compact inline icon={Timer} label={tt("todayPomodoros")} value={tt("pomodoros", { n: data.today.pomodoros })} />
        <StatCard compact inline icon={Flame} label={tt("streakDays")} value={tt("days", { n: data.streak })} tone={data.streak > 0 ? "amber" : undefined} />
      </div>

      <SettingsGroup title={tt("daily")} action={<SegmentedSelect options={ranges} value={range} onChange={setRange} />}>
        <div className="py-4">
          <BarChart
            ariaLabel={tt("dailyAria", { n: range })}
            data={
              data.days.every((d) => d.minutes === 0)
                ? []
                : data.days.map((d) => ({
                    id: d.day,
                    label: range === "7" ? weekNames[parseDay(d.day).getDay()] : md(d.day),
                    value: Math.round(d.minutes),
                  }))
            }
            formatValue={fmt}
            height={160}
            emptyLabel={tt("dailyEmpty")}
          />
        </div>
      </SettingsGroup>

      <div className="grid gap-6 sm:grid-cols-2">
        <SettingsGroup title={tt("subjects")}>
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
      <SettingsGroup title={tt("share")}>
        <SettingRow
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
