"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BarChart3 } from "lucide-react";
import { Badge, SegmentedSelect } from "@yuhuanowo/yunui";
import { ModelUsageRow } from "@yuhuanowo/yunui/ai";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/model";
import { formatCostUsd, formatTokenCount } from "@yuhuanowo/yunui/chat";
import { MetricBar, PageEmptyState, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { useCached } from "@/lib/cache";

/** Settings → Account → Usage: what the companion used for you, by model and by who paid, and what's left of the free quota. */

export interface UsageRow {
  source: "nook" | "own";
  model: string;
  kind: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  usd: number | null;
}
interface MyUsage {
  today: UsageRow[];
  month: UsageRow[];
  quota: { turns: number; usd: number; usedTurns: number; usedUsd: number; blocked: boolean };
}

// i18n: keep (the admin console reads these; it stays Chinese. The companion's own view uses the usage.kind.* keys)
const KIND_LABEL: Record<string, string> = { chat: "對話", job: "背景工作", fast: "快速工作", nudge: "主動提醒", ocr: "辨識講義", embed: "搜尋索引", check: "能力檢查" };
/** YunUI's own token and cost formats (the same as a turn's stats); a price under a cent reads "< $0.01". */
export const fmtTokens = formatTokenCount;
export const fmtUsd = (n: number | null) => (n != null && n > 0 && n < 0.01 ? "< $0.01" : formatCostUsd(n, 2));

/** Rows grouped by model (kinds summed), biggest first. */
export function byModel(rows: UsageRow[]) {
  const m = new Map<string, { model: string; calls: number; tokens: number; usd: number | null; kinds: Set<string> }>();
  for (const r of rows) {
    const x = m.get(r.model) ?? { model: r.model, calls: 0, tokens: 0, usd: null, kinds: new Set<string>() };
    x.calls += r.calls;
    x.tokens += r.inputTokens + r.outputTokens;
    if (r.usd != null) x.usd = (x.usd ?? 0) + r.usd;
    x.kinds.add(r.kind);
    m.set(r.model, x);
  }
  return [...m.values()].sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0) || b.tokens - a.tokens);
}

export function CompanionUsage() {
  const t = useTranslations("companion");
  const { value: u } = useCached<MyUsage>("account.companion-usage.v1", () => fetch("/api/agent/usage").then((r) => (r.ok ? r.json() : undefined)));
  const [range, setRange] = useState<"today" | "month">("today");
  if (!u) return null;
  const rows = u[range];
  const parts = (["nook", "own"] as const).map((src) => ({ src, list: byModel(rows.filter((r) => r.source === src)) })).filter((p) => p.list.length);
  const tk = t as unknown as (key: string) => string;
  const kindName = (k: string) => (KIND_LABEL[k] ? tk(`usage.kind.${k}`) : k);
  const q = u.quota;
  return (
    <SettingsGroup
      title={t("usage.title")}
      action={
        <SegmentedSelect
          options={[
            { value: "today", label: t("usage.today") },
            { value: "month", label: t("usage.month") },
          ]}
          value={range}
          onChange={(v) => setRange(v as "today" | "month")}
        />
      }
      footer={t("usage.footer")}
    >
      <div className="py-3">
        <MetricBar
          label={t("usage.quota")}
          value={
            <span className="text-xs tabular-nums">
              {q.blocked
                ? t("usage.paused")
                : q.usd > 0
                  ? t("usage.leftUsd", { left: Math.max(0, q.turns - q.usedTurns), usd: fmtUsd(Math.max(0, q.usd - q.usedUsd)) })
                  : t("usage.left", { left: Math.max(0, q.turns - q.usedTurns) })}
            </span>
          }
          // what is LEFT fills the bar (a full bar at 40 of 40), and it turns warm when little remains
          percentage={Math.max(0, Math.min(100, ((q.turns - q.usedTurns) / Math.max(1, q.turns)) * 100))}
          color={q.blocked || q.turns - q.usedTurns <= Math.max(1, q.turns * 0.15) ? "var(--warning)" : undefined}
          icon={false}
        />
      </div>
      {!parts.length && <PageEmptyState compact icon={BarChart3} title={range === "today" ? t("usage.emptyToday") : t("usage.emptyMonth")} />}
      {parts.map((p) => (
        <div key={p.src} className="border-t border-border py-2.5">
          <p className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="text-[11px]">
              {p.src === "nook" ? t("usage.nook") : t("usage.own")}
            </Badge>
            {t("usage.summary", {
              calls: p.list.reduce((n, x) => n + x.calls, 0),
              tokens: fmtTokens(p.list.reduce((n, x) => n + x.tokens, 0)),
              cost: fmtUsd(p.list.some((x) => x.usd != null) ? p.list.reduce((n, x) => n + (x.usd ?? 0), 0) : null),
            })}
          </p>
          <ul className="flex flex-col gap-1.5" aria-label={p.src === "nook" ? t("usage.nookAria") : t("usage.ownAria")}>
            {p.list.map((x) => (
              <li key={x.model}>
                <ModelUsageRow
                  icon={<ModelAvatar developer={getModelDeveloperId(x.model)} provider={getModelDeveloperId(x.model)} size={20} />}
                  name={x.model}
                  detail={[...x.kinds].map(kindName).join(t("usage.sep"))}
                  calls={x.calls}
                  tokens={x.tokens}
                  usd={x.usd}
                  labels={{ calls: (n) => t("usage.calls", { count: n }), tokens: (n) => fmtTokens(n) }}
                  formatCost={fmtUsd}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </SettingsGroup>
  );
}
