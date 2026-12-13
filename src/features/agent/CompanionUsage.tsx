"use client";

import { useState } from "react";
import { Badge, Progress, SegmentedSelect } from "@yuhuanowo/yunui";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/ai";
import { SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { useCached } from "@/lib/cache";

/** 設定 → 帳號 → 用量: what the companion used for you, by model and by who paid, and what's left of the free quota. */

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

export const KIND_LABEL: Record<string, string> = { chat: "對話", job: "背景工作", fast: "快速工作", nudge: "主動提醒", ocr: "辨識講義", embed: "搜尋索引", check: "能力檢查" };
export const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
export const fmtUsd = (n: number | null) => (n == null ? "—" : n < 0.01 && n > 0 ? "< $0.01" : `$${n.toFixed(2)}`);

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
  const { value: u } = useCached<MyUsage>("account.companion-usage.v1", () => fetch("/api/agent/usage").then((r) => (r.ok ? r.json() : undefined)));
  const [range, setRange] = useState<"today" | "month">("today");
  if (!u) return null;
  const rows = u[range];
  const parts = (["nook", "own"] as const).map((src) => ({ src, list: byModel(rows.filter((r) => r.source === src)) })).filter((p) => p.list.length);
  const q = u.quota;
  return (
    <SettingsGroup
      title="用量"
      action={
        <SegmentedSelect
          options={[
            { value: "today", label: "今天" },
            { value: "month", label: "這個月" },
          ]}
          value={range}
          onChange={(v) => setRange(v as "today" | "month")}
        />
      }
      footer="費用是模型服務回報的估計值；直接呼叫閘道的工作（辨識、索引）沒有價格時顯示「—」，但次數和 token 照算。"
    >
      <div className="flex flex-col gap-1.5 py-3">
        <div className="flex items-center justify-between text-sm">
          <span>今天的免費額度</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {q.blocked ? "已暫停" : `剩 ${Math.max(0, q.turns - q.usedTurns)} 次${q.usd > 0 ? ` · ${fmtUsd(Math.max(0, q.usd - q.usedUsd))}` : ""}`}
          </span>
        </div>
        <Progress value={Math.min(100, (q.usedTurns / Math.max(1, q.turns)) * 100)} className="h-1 bg-foreground/10" aria-label="今天用掉的免費額度" />
      </div>
      {!parts.length && <p className="py-3 text-sm text-muted-foreground">{range === "today" ? "今天還沒用到。" : "這個月還沒用到。"}</p>}
      {parts.map((p) => (
        <div key={p.src} className="border-t border-border py-2.5">
          <p className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="text-[11px]">
              {p.src === "nook" ? "Nook 提供" : "你的金鑰"}
            </Badge>
            {p.list.reduce((n, x) => n + x.calls, 0)} 次 · {fmtTokens(p.list.reduce((n, x) => n + x.tokens, 0))} tokens ·{" "}
            {fmtUsd(p.list.some((x) => x.usd != null) ? p.list.reduce((n, x) => n + (x.usd ?? 0), 0) : null)}
          </p>
          <ul className="flex flex-col gap-1.5" aria-label={p.src === "nook" ? "Nook 提供的用量" : "你的金鑰用量"}>
            {p.list.map((x) => (
              <li key={x.model} className="flex items-center gap-2.5 text-sm">
                <ModelAvatar developer={getModelDeveloperId(x.model)} provider={getModelDeveloperId(x.model)} size={20} />
                <span className="min-w-0 flex-1 truncate">
                  {x.model}
                  <span className="ml-1.5 text-xs text-muted-foreground">{[...x.kinds].map((k) => KIND_LABEL[k] ?? k).join("、")}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {x.calls} 次 · {fmtTokens(x.tokens)} · {fmtUsd(x.usd)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </SettingsGroup>
  );
}
