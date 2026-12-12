"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { Clock, Flame, ImageDown, Timer } from "lucide-react";
import {
  BarChart,
  Button,
  DonutChart,
  Heatmap,
  Label,
  SegmentedSelect,
  cn,
} from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { StatCard } from "@yuhuanowo/yunui/patterns";
import { useSubjects } from "@/features/tasks/subjects";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import {
  addDays,
  bestHour,
  bySubject,
  fmtMinutes,
  heatmap,
  lastNDays,
  minutesByDay,
  parseDay,
  streak,
  todayStats,
} from "./aggregate";

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];
const RANGES = [
  { value: "7", label: "7 天" },
  { value: "30", label: "30 天" },
];
const HEAT_WEEKS = 12;
const md = (day: string) => {
  const d = parseDay(day);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export function StatsPanel({ className }: { className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const today = dayKey(now);
  const since = parseDay(addDays(today, -53 * 7)).getTime();

  const rows = useLiveQuery(
    () => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(),
    [since],
  );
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
    const week = lastNDays(
      minutesByDay((rows ?? []).filter((x) => x.deletedAt == null)),
      7,
      today,
    );
    const subs = bySubject(
      (rows ?? []).filter((x) => x.deletedAt == null),
      addDays(today, -6),
    )
      .slice(0, 3)
      .map(
        (x) =>
          `${(x.subjectId ? subjects.get(x.subjectId)?.name : undefined) ?? "未分類"}~${Math.round(x.minutes)}`,
      )
      .join("|");
    const q = new URLSearchParams({
      days: week.map((d) => Math.round(d.minutes)).join(","),
      end: today,
      streak: String(data.streak),
      subjects: subs,
      scene: SPRITE_SCENES.some((x) => x.id === sceneId)
        ? sceneId
        : SPRITE_SCENES[0].id,
    });
    return `/api/week-card?${q}`;
  };

  return (
    <section className={cn("flex flex-col gap-7", className)} aria-label="統計">
      <div className="grid grid-cols-3 gap-2 max-sm:[&_svg]:hidden">
        <StatCard
          compact
          inline
          icon={Clock}
          label="今天專注"
          value={fmtMinutes(data.today.minutes)}
        />
        <StatCard
          compact
          inline
          icon={Timer}
          label="今天番茄"
          value={`${data.today.pomodoros} 顆`}
        />
        <StatCard
          compact
          inline
          icon={Flame}
          label="連續天數"
          value={`${data.streak} 天`}
          tone={data.streak > 0 ? "amber" : undefined}
        />
      </div>

      <SettingsGroup
        title="每天專注"
        action={
          <SegmentedSelect options={RANGES} value={range} onChange={setRange} />
        }
      >
        <div className="py-4">
          <BarChart
            ariaLabel={`近 ${range} 天每天專注分鐘`}
            data={
              data.days.every((d) => d.minutes === 0)
                ? []
                : data.days.map((d) => ({
                    id: d.day,
                    label:
                      range === "7"
                        ? WEEKDAY[parseDay(d.day).getDay()]
                        : md(d.day),
                    value: Math.round(d.minutes),
                  }))
            }
            formatValue={fmt}
            height={160}
            emptyLabel="這段期間還沒有專注紀錄，開始一段吧。"
          />
        </div>
      </SettingsGroup>

      <div className="grid gap-6 sm:grid-cols-2">
        <SettingsGroup title="科目">
          <div className="grid min-h-40 place-items-center py-4">
            {data.subjects.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                專注時選個科目，這裡會分出各科的時間。
              </p>
            ) : (
              <DonutChart
                ariaLabel="各科目專注時間"
                data={data.subjects.map((x) => {
                  const subj = x.subjectId
                    ? subjects.get(x.subjectId)
                    : undefined;
                  return {
                    id: x.subjectId ?? "none",
                    label: subj?.name ?? "未分類",
                    value: Math.round(x.minutes),
                    color: subj?.color,
                  };
                })}
                formatValue={fmt}
                size={152}
                center={
                  <span className="text-xs font-medium whitespace-nowrap tabular-nums">
                    {fmtMinutes(
                      data.subjects.reduce((a, b) => a + b.minutes, 0),
                    )}
                  </span>
                }
                emptyLabel="這段期間還沒有專注紀錄"
              />
            )}
          </div>
        </SettingsGroup>
        <SettingsGroup title="最近寫下的">
          {data.notes.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              專注完成時寫一句「完成了什麼」，會出現在這裡。
            </p>
          ) : (
            <ul className="flex flex-col gap-2 py-4 text-sm">
              {data.notes.map((n) => (
                <li key={n.id} className="flex gap-3">
                  <span className="w-10 shrink-0 text-xs text-muted-foreground tabular-nums">
                    {md(dayKey(n.endedAt))}
                  </span>
                  <span className="min-w-0">{n.note}</span>
                </li>
              ))}
            </ul>
          )}
        </SettingsGroup>
      </div>

      {data.total > 0 && (
        <SettingsGroup
          title={`近 ${HEAT_WEEKS} 週`}
          action={
            <span className="text-xs text-muted-foreground">
              全部 {fmtMinutes(data.total)}
              {data.best &&
                `，最常在 ${String(data.best.hour).padStart(2, "0")} 點專注`}
            </span>
          }
        >
          <div className="overflow-x-auto py-4">
            <Heatmap
              ariaLabel={`近 ${HEAT_WEEKS} 週每天專注分鐘`}
              rows={WEEKDAY}
              columns={data.grid.map((w) => md(w[0].day))}
              data={WEEKDAY.map((_, d) =>
                data.grid.map((w) =>
                  w[d].future ? null : Math.round(w[d].minutes),
                ),
              )}
              formatValue={fmt}
              // future days: YunUI's fallback read "Unavailable" in English
              unavailableLabel="還沒到"
              emptyLabel="還沒有紀錄"
              tone="success"
              density="compact"
              className="max-w-md"
            />
          </div>
        </SettingsGroup>
      )}
      <SettingsGroup title="分享">
        <SettingRow
          title="這週的分享圖"
          description="把這週畫成一張圖，配上你現在的場景。"
          control={
            <Button variant="secondary" size="sm" asChild>
              <a
                href={weekCardUrl()}
                target="_blank"
                rel="noreferrer"
                download={`nook-week-${today}.png`}
              >
                <ImageDown className="size-4" />
                下載
              </a>
            </Button>
          }
        />
      </SettingsGroup>
    </section>
  );
}
