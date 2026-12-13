"use client";

import { useEffect, useMemo, useState } from "react";
import { Coins, Hash, KeyRound, Sparkles } from "lucide-react";
import { Badge, BarChart, SegmentedSelect } from "@yuhuanowo/yunui";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/ai";
import { SettingsGroup, StatCard, StatGrid } from "@yuhuanowo/yunui/patterns";
import { KIND_LABEL, byModel, fmtTokens, fmtUsd, type UsageRow } from "@/features/agent/CompanionUsage";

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

const RANGES = [
  { value: "1", label: "今天" },
  { value: "7", label: "7 天" },
  { value: "30", label: "30 天" },
];

export function AiUsage() {
  const [days, setDays] = useState("7");
  const [data, setData] = useState<SiteUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<"usd" | "calls" | "tokens">("calls");

  useEffect(() => {
    let alive = true;
    void fetch(`/api/admin/companion/usage?days=${days}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 403 ? "只有管理員能看" : `HTTP ${r.status}`);
        return r.json();
      })
      .then((j) => alive && (setData(j), setError(null)))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [days]);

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

  if (error) return <p className="py-6 text-sm text-muted-foreground">{error}</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">讀書夥伴用量</h2>
        <SegmentedSelect options={RANGES} value={days} onChange={setDays} />
      </div>
      <StatGrid columns={4}>
        <StatCard icon={Hash} label="呼叫次數" value={data ? totals.all.calls.toLocaleString() : "—"} compact />
        <StatCard icon={Sparkles} label="Tokens" value={data ? fmtTokens(totals.all.tokens) : "—"} compact />
        <StatCard icon={Coins} label="費用（Nook 的金鑰）" value={data ? fmtUsd(totals.nook.usd) : "—"} compact />
        <StatCard icon={KeyRound} label="用自己金鑰的呼叫" value={data ? totals.own.calls.toLocaleString() : "—"} subtext={data ? `${fmtUsd(totals.own.usd)} 由他們付` : undefined} compact />
      </StatGrid>

      {Number(days) > 1 && (
        <SettingsGroup
          title="每天"
          action={
            <SegmentedSelect
              options={[
                { value: "calls", label: "次數" },
                { value: "tokens", label: "Tokens" },
                { value: "usd", label: "費用" },
              ]}
              value={metric}
              onChange={(v) => setMetric(v as typeof metric)}
            />
          }
        >
          <div className="py-4">
            <BarChart
              ariaLabel={`近 ${days} 天每天的${metric === "usd" ? "費用" : metric === "tokens" ? " tokens" : "呼叫次數"}`}
              data={chart.every((c) => !c.value) ? [] : chart}
              formatValue={metric === "usd" ? (v) => `$${v.toFixed(2)}` : metric === "tokens" ? fmtTokens : undefined}
              emptyLabel="這段時間沒有用量"
              height={180}
            />
          </div>
        </SettingsGroup>
      )}

      <SettingsGroup title="依模型" footer="費用是模型服務回報的估計；直接呼叫閘道的工作（辨識、索引、能力檢查）沒有價格時顯示「—」。">
        {data && !data.byModel.length && <p className="py-3 text-sm text-muted-foreground">這段時間沒有用量。</p>}
        {(["nook", "own"] as const).map((src) => {
          const list = byModel((data?.byModel ?? []).filter((r) => r.source === src));
          if (!list.length) return null;
          return (
            <div key={src} className="py-2.5">
              <Badge variant="outline" className="mb-2 text-[11px]">
                {src === "nook" ? "Nook 的金鑰" : "使用者自己的金鑰"}
              </Badge>
              <ul className="flex flex-col gap-1.5" aria-label={src === "nook" ? "Nook 的金鑰，依模型" : "自己的金鑰，依模型"}>
                {list.map((x) => (
                  <li key={x.model} className="flex items-center gap-2.5 text-sm">
                    <ModelAvatar developer={getModelDeveloperId(x.model)} provider={getModelDeveloperId(x.model)} size={22} />
                    <span className="min-w-0 flex-1 truncate">
                      {x.model}
                      <span className="ml-1.5 text-xs text-muted-foreground">{[...x.kinds].map((k) => KIND_LABEL[k] ?? k).join("、")}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {x.calls.toLocaleString()} 次 · {fmtTokens(x.tokens)} · {fmtUsd(x.usd)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </SettingsGroup>

      <SettingsGroup title="用得最多的人">
        {data && !data.top.length && <p className="py-3 text-sm text-muted-foreground">這段時間沒有人用。</p>}
        <ol className="flex flex-col divide-y divide-border" aria-label="用得最多的人">
          {(data?.top ?? []).map((t, i) => (
            <li key={t.userId ?? i} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{t.name || "（沒登入）"}</span>
                <span className="block truncate text-xs text-muted-foreground">{t.email}</span>
              </span>
              {t.ownCalls > 0 && (
                <Badge variant="outline" className="text-[11px]">
                  自己的金鑰 {t.ownCalls}
                </Badge>
              )}
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {t.calls} 次 · {fmtTokens(t.tokens)} · {fmtUsd(t.usd)}
              </span>
            </li>
          ))}
        </ol>
      </SettingsGroup>
    </div>
  );
}
