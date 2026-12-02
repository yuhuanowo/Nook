"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Clock, Flame, Timer } from "lucide-react";
import { Button, cn } from "@yuhuanowo/yunui";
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

const ACCENT = "#ffc27a";
const FOCUS = "#ff8f73";
const HEAT = ["rgba(255,255,255,0.07)", "rgba(255,194,122,0.28)", "rgba(255,194,122,0.5)", "rgba(255,194,122,0.75)", "#ffc27a"];
const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];
const RANGES = [
  { days: 7, label: "7 天" },
  { days: 30, label: "30 天" },
  { days: 365, label: "全年" },
] as const;

export function StatsPanel({ className }: { className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const today = dayKey(now);
  const since = parseDay(addDays(today, -53 * 7)).getTime();

  const rows = useLiveQuery(() => getDb().sessions.where("startedAt").aboveOrEqual(since).toArray(), [since]);
  const { byId: subjects } = useSubjects();
  const [range, setRange] = useState<7 | 30 | 365>(7);
  const [hover, setHover] = useState<{ day: string; minutes: number } | null>(null);

  const data = useMemo(() => {
    const sessions = (rows ?? []).filter((s) => s.deletedAt == null);
    const byDay = minutesByDay(sessions);
    return {
      sessions,
      today: todayStats(sessions, today),
      streak: streak(byDay, today),
      week: lastNDays(byDay, 7, today),
      grid: heatmap(byDay, today),
      best: bestHour(sessions),
      subjects: bySubject(sessions, addDays(today, -(range - 1))),
      total: [...byDay.values()].reduce((a, b) => a + b, 0),
    };
  }, [rows, today, range]);

  const weekMax = Math.max(1, ...data.week.map((d) => d.minutes));
  const subjMax = Math.max(1, ...data.subjects.map((s) => s.minutes));

  return (
    <section className={cn("flex flex-col gap-3 text-sm text-white/90", className)} aria-label="統計">
      <div className="grid grid-cols-3 gap-1.5">
        <Tile icon={<Clock className="size-3.5" />} label="今日專注" value={fmtMinutes(data.today.minutes)} />
        <Tile icon={<Timer className="size-3.5" />} label="今日番茄" value={`${data.today.pomodoros} 顆`} />
        <Tile icon={<Flame className="size-3.5" />} label="連續天數" value={`${data.streak} 天`} accent={data.streak > 0} />
      </div>

      <div>
        <h3 className="mb-1.5 text-xs text-white/55">近 7 天</h3>
        <div className="flex h-24 items-end gap-1.5" role="img" aria-label={`近 7 天專注分鐘：${data.week.map((d) => Math.round(d.minutes)).join("、")}`}>
          {data.week.map((d, i) => {
            const isToday = i === 6;
            return (
              <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.day} · ${Math.round(d.minutes)} 分`}>
                <span className="text-[10px] tabular-nums text-white/50">{d.minutes > 0 ? Math.round(d.minutes) : ""}</span>
                <div
                  className="w-full rounded-t-sm transition-[height] duration-300"
                  style={{
                    height: `${Math.max(d.minutes > 0 ? 4 : 2, (d.minutes / weekMax) * 100 * 0.62)}%`,
                    background: isToday ? FOCUS : d.minutes > 0 ? ACCENT : "rgba(255,255,255,0.1)",
                    opacity: isToday || d.minutes === 0 ? 1 : 0.8,
                  }}
                />
                <span className={cn("text-[10px]", isToday ? "text-white" : "text-white/45")}>
                  {WEEKDAY[parseDay(d.day).getDay()]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <h3 className="text-xs text-white/55">科目分佈</h3>
          <div role="radiogroup" aria-label="統計範圍" className="flex gap-0.5 rounded-md bg-white/5 p-0.5">
            {RANGES.map((r) => (
              <Button
                key={r.days}
                variant="ghost"
                type="button"
                role="radio"
                aria-checked={range === r.days}
                onClick={() => setRange(r.days)}
                className={cn(
                  "h-auto min-w-0 rounded px-1.5 py-0.5 text-[10px] font-normal outline-none focus-visible:ring-2 focus-visible:ring-[#ffc27a]/60",
                  range === r.days ? "bg-white/15 text-white" : "text-white/50 hover:text-white/80",
                )}
              >
                {r.label}
              </Button>
            ))}
          </div>
        </div>
        {data.subjects.length === 0 ? (
          <p className="text-xs text-white/40">這段期間還沒有專注紀錄。</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {data.subjects.map((s) => {
              const subj = s.subjectId ? subjects.get(s.subjectId) : undefined;
              return (
                <li key={s.subjectId ?? "none"} className="flex items-center gap-2 text-xs">
                  <span className="w-16 shrink-0 truncate text-white/75">{subj?.name ?? "未分類"}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${(s.minutes / subjMax) * 100}%`, background: subj?.color ?? "rgba(255,255,255,0.4)" }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right tabular-nums text-white/55">{fmtMinutes(s.minutes)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-white/55">
          <h3>過去一年</h3>
          <span className="tabular-nums" aria-live="polite">
            {hover ? `${hover.day} · ${Math.round(hover.minutes)} 分鐘` : `共 ${fmtMinutes(data.total)}`}
          </span>
        </div>
        <div
          className="grid w-full gap-[2px]"
          style={{ gridTemplateColumns: "repeat(53, minmax(0, 1fr))", gridTemplateRows: "repeat(7, auto)", gridAutoFlow: "column" }}
          role="img"
          aria-label={`過去一年專注熱度圖，共 ${Math.round(data.total)} 分鐘`}
          onMouseLeave={() => setHover(null)}
        >
          {data.grid.flat().map((c) => (
            <div
              key={c.day}
              title={`${c.day} · ${Math.round(c.minutes)} 分鐘`}
              onMouseEnter={() => !c.future && setHover({ day: c.day, minutes: c.minutes })}
              className="aspect-square rounded-[2px]"
              style={{ background: c.future ? "transparent" : HEAT[c.level], outline: c.day === today ? `1px solid ${FOCUS}` : undefined }}
            />
          ))}
        </div>
      </div>

      <p className="border-t border-white/10 pt-2 text-xs text-white/60">
        最佳專注時段：
        <span style={{ color: data.best ? ACCENT : undefined }}>
          {data.best ? `${String(data.best.hour).padStart(2, "0")}:00–${String((data.best.hour + 1) % 24).padStart(2, "0")}:00` : "累積更多紀錄後顯示"}
        </span>
      </p>
    </section>
  );
}

function Tile({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5">
      <div className="flex items-center gap-1 text-[10px] text-white/50" style={accent ? { color: FOCUS } : undefined}>
        {icon}
        {label}
      </div>
      <div className="mt-0.5 truncate text-base font-medium tabular-nums">{value}</div>
    </div>
  );
}
