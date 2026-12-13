"use client";

import { Info } from "lucide-react";
import { cn } from "../lib/cn";
import { Badge, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../primitives";

export interface GenerationStatsLabels {
  tokens?: string;
  speed?: string;
  latency?: string;
  /** Prefix of the model name in the compact tooltip. Omit the model line's prefix by passing "". */
  model?: string;
  /** First-token time, e.g. "First token". */
  firstToken?: string;
  /** Cost, e.g. "Cost". */
  cost?: string;
  inputTokens?: string;
  outputTokens?: string;
  /** Accessible name of the compact trigger. */
  details?: string;
}

export interface GenerationStatsProps {
  /** Output token count (e.g. `completion_tokens` from an OpenAI-style usage). */
  tokens?: number;
  /** Input (prompt) token count. Shown only when given. */
  inputTokens?: number;
  /** Output token count; same as `tokens`, and wins over it when both are given. */
  outputTokens?: number;
  /** Throughput in tokens/second. If omitted but `tokens` + `latencyMs`
   *  are given, it's derived as `tokens / (latencyMs / 1000)`; `null` hides it
   *  (when latency includes tool time, a derived rate would mislead). */
  tokensPerSecond?: number | null;
  /** Total generation latency in milliseconds. */
  latencyMs?: number;
  /** Time to the first token, in milliseconds. */
  firstTokenMs?: number;
  /** Model name or label. */
  model?: string;
  /** Cost in US dollars. */
  costUsd?: number;
  /**
   * `false` (default) is a row of badges. `true` is one quiet info button whose
   * tooltip lists every metric, for placing inside an answer's action row.
   */
  compact?: boolean;
  /** Localized unit labels — components carry no copy of their own. */
  labels?: GenerationStatsLabels;
  /** Format the latency (and first-token) chip yourself (e.g. `8.8 s`). Replaces `${ms} ${labels.latency}`. */
  formatLatency?: (latencyMs: number) => string;
  /** Format the cost yourself. Default `$0.0042`. */
  formatCost?: (usd: number) => string;
  className?: string;
}

/** 2570 → "2.57K", 1_200_000 → "1.20M". The one token-count format of every YunUI stat. */
export function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return `${n}`;
}
const compactNumber = formatTokenCount;

/** 0.0123 → "$0.0123", 0 → "$0.0000"; `null`/`undefined` (no price known) → "—". */
export function formatCostUsd(usd: number | null | undefined, digits = 4): string {
  return usd == null ? "—" : `$${usd.toFixed(digits)}`;
}

/**
 * Metric chips for an assistant turn — token counts, throughput, latency, and
 * optionally model, first-token time and cost. Each metric is a YunUI `Badge`,
 * so a generation stat reads as a peer of every other chip in the system; with
 * `compact` it collapses into one info button with a tooltip. Presentational and
 * data-driven; pass labels for i18n (defaults are English). Renders nothing when
 * there's no data.
 */
export function GenerationStats({
  tokens,
  inputTokens,
  outputTokens,
  tokensPerSecond,
  latencyMs,
  firstTokenMs,
  model,
  costUsd,
  compact,
  labels,
  formatLatency,
  formatCost,
  className,
}: GenerationStatsProps) {
  const out = outputTokens ?? tokens;
  const speed = tokensPerSecond === null ? undefined : (tokensPerSecond ?? (out && latencyMs && latencyMs > 0 ? (out / latencyMs) * 1000 : undefined));
  const ms = (v: number) => (formatLatency ? formatLatency(v) : `${v} ${labels?.latency ?? "ms"}`);
  const usd = (v: number) => (formatCost ? formatCost(v) : `$${v.toFixed(4)}`);

  if (out == null && inputTokens == null && speed == null && latencyMs == null && firstTokenMs == null && !model && costUsd == null) return null;

  if (compact) {
    const rows: [string, string][] = [];
    if (model) rows.push([labels?.model ?? "Model", model]);
    if (inputTokens != null) rows.push([labels?.inputTokens ?? "Input", `${compactNumber(inputTokens)} ${labels?.tokens ?? "tokens"}`]);
    if (out != null) rows.push([labels?.outputTokens ?? "Output", `${compactNumber(out)} ${labels?.tokens ?? "tokens"}`]);
    if (speed != null) rows.push([labels?.speed ?? "tok/s", speed.toFixed(1)]);
    if (latencyMs != null) rows.push([labels?.latency ?? "Latency", ms(latencyMs)]);
    if (firstTokenMs != null) rows.push([labels?.firstToken ?? "First token", ms(firstTokenMs)]);
    if (costUsd != null) rows.push([labels?.cost ?? "Cost", usd(costUsd)]);
    return (
      <TooltipProvider delayDuration={180}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              data-yunui="generation-stats"
              data-compact
              aria-label={labels?.details ?? "Generation details"}
              className={cn("inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50", className)}
            >
              <Info aria-hidden className="size-[15px]" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" align="start" sideOffset={8} className="w-max max-w-[min(280px,calc(100vw-24px))] rounded-xl border border-border bg-popover px-3 py-2 text-popover-foreground shadow-lg shadow-black/5">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11.5px] leading-4">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 break-words text-right font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <div data-yunui="generation-stats" className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {model ? <Badge>{model}</Badge> : null}
      {inputTokens != null && (
        <Badge>
          {compactNumber(inputTokens)} {labels?.inputTokens ?? "in"}
        </Badge>
      )}
      {out != null && (
        <Badge>
          {compactNumber(out)} {labels?.tokens ?? "tokens"}
        </Badge>
      )}
      {speed != null && (
        <Badge>
          {speed.toFixed(1)} {labels?.speed ?? "tok/s"}
        </Badge>
      )}
      {latencyMs != null && <Badge>{ms(latencyMs)}</Badge>}
      {firstTokenMs != null && (
        <Badge>
          {labels?.firstToken ?? "First token"} {ms(firstTokenMs)}
        </Badge>
      )}
      {costUsd != null && <Badge>{usd(costUsd)}</Badge>}
    </div>
  );
}
