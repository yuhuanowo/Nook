"use client";

import { TimeSeriesChart } from "@yuhuanowo/yunui";
import { StatCard } from "@yuhuanowo/yunui/patterns";
import { Bot, DoorOpen, FolderOpen, Timer, UserPlus, Users } from "lucide-react";
import { ago, fmtBytes, fmtUsd, useAdmin } from "./api";
import { Panel, Section } from "./parts";

interface Overview {
  users: { total: number; newWeek: number; activeToday: number };
  focus: { todayMin: number; weekMin: number };
  rooms: { live: number; people: number };
  files: { count: number; bytes: number };
  ai: { turns: number; nudges: number; usd: number; people: number };
  series: { day: string; newUsers: number; focusMin: number; aiTurns: number }[];
  errors: { at: number; text: string }[];
  failedJobs: { id: string; title: string; error: string | null; at: number }[];
}

const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : `${m} 分`);

export function OverviewSection() {
  const { data: d, error, loading, reload } = useAdmin<Overview>("/api/admin/overview");
  const points = (d?.series ?? []).map((p) => ({ x: Date.parse(`${p.day}T12:00:00`), values: { newUsers: p.newUsers, aiTurns: p.aiTurns, focusMin: p.focusMin } }));
  const any = (k: "newUsers" | "aiTurns" | "focusMin") => (d?.series ?? []).some((p) => p[k] > 0);
  const quiet = <p className="px-4 py-16 text-center text-sm text-muted-foreground">這兩週還沒有紀錄</p>;
  const day = (x: number) => new Date(x).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" });
  return (
    <Section title="總覽" description="今天和這一週，整個網站的狀況。" onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard compact valueFirst icon={Users} label="使用者" value={d.users.total} subtext={`今天上線 ${d.users.activeToday}`} />
            <StatCard compact valueFirst icon={UserPlus} label="這週新註冊" value={d.users.newWeek} />
            <StatCard compact valueFirst icon={Timer} label="今天專注" value={hours(d.focus.todayMin)} subtext={`這週 ${hours(d.focus.weekMin)}`} />
            <StatCard compact valueFirst icon={DoorOpen} label="開著的讀書房" value={d.rooms.live} subtext={`${d.rooms.people} 人在裡面`} />
            <StatCard compact valueFirst icon={FolderOpen} label="資料夾檔案" value={d.files.count} subtext={fmtBytes(d.files.bytes)} />
            <StatCard compact valueFirst icon={Bot} label="今天問夥伴" value={d.ai.turns} subtext={`${d.ai.people} 人 · ${fmtUsd(d.ai.usd)}`} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="這兩週" description="每天的新註冊與問夥伴次數">
              {!any("newUsers") && !any("aiTurns") ? (
                quiet
              ) : (
                <div className="p-3">
                  <TimeSeriesChart
                    data={points}
                    series={[
                      { key: "newUsers", label: "新註冊", tone: "accent" },
                      { key: "aiTurns", label: "問夥伴", tone: "info" },
                    ]}
                    ariaLabel="這兩週每天的新註冊與問夥伴次數"
                    emptyLabel="還沒有資料"
                    formatX={day}
                    height={220}
                  />
                </div>
              )}
            </Panel>
            <Panel title="每天專注分鐘" description="所有登入的人加起來">
              {!any("focusMin") ? (
                quiet
              ) : (
                <div className="p-3">
                  <TimeSeriesChart
                    data={points}
                    series={[{ key: "focusMin", label: "專注分鐘", tone: "success" }]}
                    ariaLabel="這兩週每天的專注分鐘"
                    emptyLabel="還沒有資料"
                    formatX={day}
                    height={220}
                  />
                </div>
              )}
            </Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="最近的錯誤" description="伺服器記下的最後幾筆（重新啟動後清空）">
              {d.errors.length ? (
                <ul className="divide-y divide-border">
                  {d.errors.map((e, i) => (
                    <li key={i} className="px-4 py-2.5">
                      <p className="line-clamp-2 font-mono text-xs">{e.text}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{ago(e.at)}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">沒有錯誤</p>
              )}
            </Panel>
            <Panel title="失敗的背景工作" description="讀檔案、整理資料時沒做完的">
              {d.failedJobs.length ? (
                <ul className="divide-y divide-border">
                  {d.failedJobs.map((j) => (
                    <li key={j.id} className="px-4 py-2.5">
                      <p className="truncate text-sm">{j.title}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {j.error ?? "沒有原因"} · {ago(j.at)}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">都很順利</p>
              )}
            </Panel>
          </div>
        </>
      )}
    </Section>
  );
}
