"use client";

import { TimeSeriesChart } from "@yuhuanowo/yunui";
import { StatCard } from "@yuhuanowo/yunui/patterns";
import { useTranslations } from "next-intl";
import { Bot, DoorOpen, FolderOpen, Timer, UserPlus, Users } from "lucide-react";
import { currentLocale } from "@/i18n/translator";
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

export function OverviewSection() {
  const t = useTranslations("admin");
  const { data: d, error, loading, reload } = useAdmin<Overview>("/api/admin/overview");
  const points = (d?.series ?? []).map((p) => ({ x: Date.parse(`${p.day}T12:00:00`), values: { newUsers: p.newUsers, aiTurns: p.aiTurns, focusMin: p.focusMin } }));
  const any = (k: "newUsers" | "aiTurns" | "focusMin") => (d?.series ?? []).some((p) => p[k] > 0);
  const quiet = <p className="px-4 py-16 text-center text-sm text-muted-foreground">{t("overview.series.empty")}</p>;
  const day = (x: number) => new Date(x).toLocaleDateString(currentLocale(), { month: "numeric", day: "numeric" });
  const hours = (m: number) => (m >= 60 ? t("common.span.hm", { h: Math.floor(m / 60), m: m % 60 }) : t("common.span.m", { m }));
  return (
    <Section title={t("nav.overview")} description={t("overview.description")} onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard compact valueFirst icon={Users} label={t("overview.stats.users")} value={d.users.total} subtext={t("overview.stats.usersSub", { n: d.users.activeToday })} />
            <StatCard compact valueFirst icon={UserPlus} label={t("overview.stats.newWeek")} value={d.users.newWeek} />
            <StatCard
              compact
              valueFirst
              icon={Timer}
              label={t("overview.stats.focusToday")}
              value={hours(d.focus.todayMin)}
              subtext={t("overview.stats.focusWeek", { time: hours(d.focus.weekMin) })}
            />
            <StatCard compact valueFirst icon={DoorOpen} label={t("overview.stats.rooms")} value={d.rooms.live} subtext={t("overview.stats.roomsPeople", { n: d.rooms.people })} />
            <StatCard compact valueFirst icon={FolderOpen} label={t("overview.stats.files")} value={d.files.count} subtext={fmtBytes(d.files.bytes)} />
            <StatCard compact valueFirst icon={Bot} label={t("overview.stats.ai")} value={d.ai.turns} subtext={t("overview.stats.aiSub", { people: d.ai.people, usd: fmtUsd(d.ai.usd) })} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title={t("overview.series.title")} description={t("overview.series.desc")}>
              {!any("newUsers") && !any("aiTurns") ? (
                quiet
              ) : (
                <div className="p-3">
                  <TimeSeriesChart
                    data={points}
                    series={[
                      { key: "newUsers", label: t("overview.series.newUsers"), tone: "accent" },
                      { key: "aiTurns", label: t("overview.series.aiTurns"), tone: "info" },
                    ]}
                    ariaLabel={t("overview.series.aria")}
                    emptyLabel={t("overview.series.noData")}
                    formatX={day}
                    height={220}
                  />
                </div>
              )}
            </Panel>
            <Panel title={t("overview.focus.title")} description={t("overview.focus.desc")}>
              {!any("focusMin") ? (
                quiet
              ) : (
                <div className="p-3">
                  <TimeSeriesChart
                    data={points}
                    series={[{ key: "focusMin", label: t("overview.focus.label"), tone: "success" }]}
                    ariaLabel={t("overview.focus.aria")}
                    emptyLabel={t("overview.series.noData")}
                    formatX={day}
                    height={220}
                  />
                </div>
              )}
            </Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title={t("overview.errors.title")} description={t("overview.errors.desc")}>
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
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("overview.errors.empty")}</p>
              )}
            </Panel>
            <Panel title={t("overview.jobs.title")} description={t("overview.jobs.desc")}>
              {d.failedJobs.length ? (
                <ul className="divide-y divide-border">
                  {d.failedJobs.map((j) => (
                    <li key={j.id} className="px-4 py-2.5">
                      <p className="truncate text-sm">{j.title}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {j.error ?? t("common.noReason")} · {ago(j.at)}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("overview.jobs.empty")}</p>
              )}
            </Panel>
          </div>
        </>
      )}
    </Section>
  );
}
