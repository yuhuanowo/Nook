"use client";

import * as React from "react";
import { cn } from "../lib/cn";
import { formatCostUsd, formatTokenCount } from "../chat/generation-stats";

export interface ModelUsageRowLabels {
  /** "12 calls". Default English with a singular. */
  calls?: (n: number) => string;
  /** "3.40K tokens". Default `${formatTokenCount(n)} tokens`. */
  tokens?: (n: number) => string;
}

export interface ModelUsageRowProps {
  /** The model's mark (an avatar in a rounded tile). */
  icon?: React.ReactNode;
  name: React.ReactNode;
  /** A muted line after the name: what it was used for. */
  detail?: React.ReactNode;
  calls?: number;
  tokens?: number;
  /** Cost in USD; `null` means the price is unknown and shows "—". Omit to leave the cost out. */
  usd?: number | null;
  /** 0–100: this row's share of the whole, drawn as a thin bar under the line. */
  share?: number;
  /** Replace the number formatting (default: `formatTokenCount`, `formatCostUsd(usd, 2)`). */
  formatTokens?: (n: number) => string;
  formatCost?: (usd: number | null) => string;
  labels?: ModelUsageRowLabels;
  className?: string;
}

/**
 * One model's line in a usage list: its mark and name, what it did, and calls ·
 * tokens · cost, formatted the way `GenerationStats` formats them. Presentational;
 * the host sums its own data.
 */
export function ModelUsageRow({ icon, name, detail, calls, tokens, usd, share, formatTokens, formatCost, labels, className }: ModelUsageRowProps) {
  const parts = [
    calls != null ? (labels?.calls ? labels.calls(calls) : `${calls.toLocaleString()} ${calls === 1 ? "call" : "calls"}`) : null,
    tokens != null ? (labels?.tokens ? labels.tokens(tokens) : `${(formatTokens ?? formatTokenCount)(tokens)} tokens`) : null,
    usd !== undefined ? (formatCost ?? ((v: number | null) => formatCostUsd(v, 2)))(usd) : null,
  ].filter((x): x is string => x != null);
  return (
    <div data-yunui="model-usage-row" className={cn("min-w-0", className)}>
      <div className="flex items-center gap-2.5 text-sm">
        {icon != null && <span className="shrink-0">{icon}</span>}
        {/* wide: name and detail share one truncated line; narrow: the detail drops to a second line instead of being cut off */}
        <span className="min-w-0 flex-1 truncate max-sm:whitespace-normal">
          <span className="max-sm:block max-sm:truncate">{name}</span>
          {detail != null && <span className="ml-1.5 text-xs text-muted-foreground max-sm:ml-0 max-sm:block max-sm:leading-4">{detail}</span>}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{parts.join(" · ")}</span>
      </div>
      {share != null && (
        <div className={cn("mt-1 h-1 overflow-hidden rounded-full bg-muted", icon != null && "ml-[calc(1.25rem+0.625rem)]")}>
          <div role="presentation" className="h-full rounded-full bg-primary/60" style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
        </div>
      )}
    </div>
  );
}
