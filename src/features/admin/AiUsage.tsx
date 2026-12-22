"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, Coins, Hash, KeyRound, Sparkles, Users } from "lucide-react";
import { Badge, BarChart, SegmentedSelect } from "@yuhuanowo/yunui";
import { ModelUsageRow } from "@yuhuanowo/yunui/ai";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/model";
import { PageEmptyState, PageErrorState, PageLoadingState, RankedList, SettingsGroup, StatCard, StatGrid } from "@yuhuanowo/yunui/patterns";
import { byModel, fmtTokens, fmtUsd, type UsageRow } from "@/features/agent/CompanionUsage";

/*
 * The companion's usage across everyone, for /admin (no props; fetches /api/admin/companion/usage):
 * today / 7 / 30 days, by model, cost and tokens, who used the most, and a daily chart.
 * Split by who paid: Nook's key, or people's own keys.
 */

interface SiteUsage {
  since: string;
  byModel: UsageRow[];
  daily: { day: string; source: "nook" | "own"; calls: number; tokens: number; usd: number }[];
  top: { userId: string | null; name: string; email: string; calls: number; tokens: number; usd: number; ownCalls: number }[];
}

const KINDS = ["chat", "job", "fast", "nudge", "ocr", "embed", "check"] as const;
type Kind = (typeof KINDS)[number];
type Metric = "usd" | "calls" | "tokens";

export function AiUsage() {
  const t = useTranslations("admin");
  const tc = useTranslations("companion");
  const [days, setDays] = useState("7");
  const [data, setData] = useState<SiteUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>("calls");

  useEffect(() => {
    let alive = true;
    void fetch(`/api/admin/companion/usage?days=${days}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 403 ? t("companion.onlyAdmins") : `HTTP ${r.status}`);
        return r.json();
      })
      .then((j) => alive && (setData(j), setError(null)))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [days, t]);

  const totals = useMemo(() => {
    const rows = data?.byModel ?? [];
    const sum = (src?: "nook" | "own") => rows.filter((r) => !src || r.source === src);
    const add = (rs: UsageRow[]) => ({
      calls: rs.reduce((n, r) => n + r.calls, 0),
      tokens: rs.reduce((n, r) => n + r.inputTokens + r.outputTokens, 0),
      usd: rs.some((r) => r.usd != null) ? rs.reduce((n, r) => n + (r.usd ?? 0), 0) : null,
    });
    return { all: add(sum()), nook: add(sum("nook")), own: add(sum("own")) };
  }, [data]);

  const chart = useMemo(() => {
    if (!data) return [];
    const n = Number(days);
    const out: { id: string; label: string; value: number }[] = [];
    // from the server's first day forward, so the chart doesn't depend on the browser's clock
    const start = Date.parse(`${data.since}T00:00:00Z`);
    for (let i = 0; i < n; i++) {
      const d = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      const rows = data.daily.filter((x) => x.day === d);
      const v = rows.reduce((s, x) => s + (metric === "usd" ? x.usd : metric === "tokens" ? x.tokens : x.calls), 0);
      out.push({ id: d, label: `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`, value: metric === "usd" ? Math.round(v * 100) / 100 : v });
    }
    return out;
  }, [data, days, metric]);

  const kind = (k: string) => ((KINDS as readonly string[]).includes(k) ? tc(`usage.kind.${k as Kind}`) : k);

  if (error) return <PageErrorState compact message={error} retryLabel={t("common.reload")} onRetry={() => location.reload()} />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("usage.title")}</h2>
        <SegmentedSelect
          options={[
            { value: "1", label: t("usage.ranges.today") },
            { value: "7", label: t("usage.ranges.days7") },
            { value: "30", label: t("usage.ranges.days30") },
          ]}
          value={days}
          onChange={setDays}
        />
      </div>
      <StatGrid columns={4}>
        <StatCard icon={Hash} label={t("usage.stats.calls")} value={data ? totals.all.calls.toLocaleString() : "—"} compact />
        <StatCard icon={Sparkles} label={t("usage.stats.tokens")} value={data ? fmtTokens(totals.all.tokens) : "—"} compact />
        <StatCard icon={Coins} label={t("usage.stats.cost")} value={data ? fmtUsd(totals.nook.usd) : "—"} compact />
        <StatCard
          icon={KeyRound}
          label={t("usage.stats.ownCalls")}
          value={data ? totals.own.calls.toLocaleString() : "—"}
          subtext={data ? t("usage.stats.ownSub", { usd: fmtUsd(totals.own.usd) }) : undefined}
          compact
        />
      </StatGrid>

      {Number(days) > 1 && (
        <SettingsGroup
          title={t("usage.daily.title")}
          action={
            <SegmentedSelect
              options={[
                { value: "calls", label: t("usage.daily.metric.calls") },
                { value: "tokens", label: t("usage.daily.metric.tokens") },
                { value: "usd", label: t("usage.daily.metric.usd") },
              ]}
              value={metric}
              onChange={(v) => setMetric(v as Metric)}
            />
          }
        >
          <div className="py-4">
            <BarChart
              ariaLabel={t("usage.daily.chartAria", { metric: t(`usage.daily.metricLong.${metric}`), days })}
              data={chart.every((c) => !c.value) ? [] : chart}
              formatValue={metric === "usd" ? (v) => `$${v.toFixed(2)}` : metric === "tokens" ? fmtTokens : undefined}
              emptyLabel={t("usage.daily.empty")}
              height={180}
              // every bar carries its value; a "$12.34" maximum would collide with the axis gutter
              axis={false}
            />
          </div>
        </SettingsGroup>
      )}

      <SettingsGroup title={t("usage.byModel.title")} footer={t("usage.byModel.footer")}>
        {!data && <PageLoadingState compact message={t("companion.loading")} />}
        {data && !data.byModel.length && <PageEmptyState compact icon={BarChart3} title={t("usage.byModel.empty")} />}
        {(["nook", "own"] as const).map((src) => {
          const list = byModel((data?.byModel ?? []).filter((r) => r.source === src));
          if (!list.length) return null;
          return (
            <div key={src} className="py-2.5">
              <Badge variant="outline" className="mb-2 text-[11px]">
                {src === "nook" ? t("usage.byModel.nookKey") : t("usage.byModel.ownKey")}
              </Badge>
              <ul className="flex flex-col gap-1.5" aria-label={src === "nook" ? t("usage.byModel.nookAria") : t("usage.byModel.ownAria")}>
                {list.map((x) => (
                  <li key={x.model}>
                    <ModelUsageRow
                      icon={<ModelAvatar developer={getModelDeveloperId(x.model)} provider={getModelDeveloperId(x.model)} size={22} />}
                      name={x.model}
                      detail={[...x.kinds].map(kind).join(t("common.listSep"))}
                      calls={x.calls}
                      tokens={x.tokens}
                      usd={x.usd}
                      labels={{ calls: (n) => tc("usage.calls", { count: n }), tokens: (n) => fmtTokens(n) }}
                      formatCost={fmtUsd}
                    />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </SettingsGroup>

      <SettingsGroup title={t("usage.top.title")}>
        {!data && <PageLoadingState compact message={t("companion.loading")} />}
        {data && (
          <RankedList
            ariaLabel={t("usage.top.title")}
            empty={<PageEmptyState compact icon={Users} title={t("usage.top.empty")} />}
            items={data.top.map((x, i) => ({
              id: x.userId ?? String(i),
              title: x.name || t("usage.top.noName"),
              subtitle: x.email,
              badges:
                x.ownCalls > 0 ? (
                  <Badge variant="outline" className="text-[11px]">
                    {t("usage.top.ownKeyCount", { n: x.ownCalls })}
                  </Badge>
                ) : undefined,
              value: t("usage.top.value", { calls: x.calls, tokens: fmtTokens(x.tokens), usd: fmtUsd(x.usd) }),
            }))}
          />
        )}
      </SettingsGroup>
    </div>
  );
}
