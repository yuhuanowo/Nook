"use client";

import * as React from "react";
import { Check, CircleAlert, Hourglass, X } from "lucide-react";
import { cn } from "../lib/cn";
import { Button, Progress } from "../primitives";
import { IconTile } from "../patterns/brand-icons";
import { AgentRunStatus, type AgentRunState } from "./agent-run-status";
import { AgentTimeline, type AgentTimelineLabels, type AgentTimelineTaskBlock } from "./agent-timeline";

export type AgentJobStatus = "running" | "done" | "failed" | "cancelled";

export interface AgentJobCardLabels extends AgentTimelineLabels {
  /** The stop button. Default "Stop". */
  cancel?: string;
  /** Accessible name of the progress bar. Default "Progress". */
  progress?: string;
}

export interface AgentJobCardProps {
  title: React.ReactNode;
  /** The leading mark; shown in a rounded-square tile. An hourglass while running and a check when done by default. */
  icon?: React.ReactNode;
  status: AgentJobStatus;
  /** Steps finished and steps in all: drives the progress bar while running. */
  done?: number;
  total?: number;
  /** The one status line ("Reading 2 of 5 · you can do something else"), shown with `AgentRunStatus`. */
  statusText?: string;
  /** Stop the job. The button shows only while running. */
  onCancel?: () => void;
  /** The job's steps, as timeline task blocks. Open while running, collapsed once finished. */
  steps?: readonly AgentTimelineTaskBlock[];
  /** What the job produced (a note, a quiz…): sits below the steps, inside the card. */
  result?: React.ReactNode;
  /** Plain placement inside something that already is a row or card: no border, no tile, no title (the title stays as the accessible name). */
  compact?: boolean;
  labels?: AgentJobCardLabels;
  className?: string;
}

const PHASE: Record<AgentJobStatus, AgentRunState> = { running: "acting", done: "completed", failed: "failed", cancelled: "cancelled" };

/**
 * A background job in a conversation: what it is, one status line, a progress
 * bar, the steps it takes and, when it lands, what it made. Presentational: the
 * host polls the job and maps it onto these props.
 */
export function AgentJobCard({ title, icon, status, done = 0, total = 0, statusText, onCancel, steps = [], result, compact, labels, className }: AgentJobCardProps) {
  const running = status === "running";
  const { cancel, progress, ...timelineLabels } = labels ?? {};
  const summary = timelineLabels.summary ?? (() => (running ? `Step ${Math.min(done + 1, Math.max(total, 1))} of ${Math.max(total, 1)}` : `${steps.length} ${steps.length === 1 ? "step" : "steps"}`));
  const pct = Math.max(4, Math.round(((done + 0.5) / Math.max(1, total)) * 100));
  const tileIcon = icon ?? (running ? <Hourglass /> : status === "done" ? <Check /> : status === "failed" ? <CircleAlert /> : <X />);
  const stop = running && onCancel ? (
    <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" onClick={onCancel}>
      {cancel ?? "Stop"}
    </Button>
  ) : null;
  const status_ = statusText != null ? <AgentRunStatus label={statusText} phase={PHASE[status]} active={running} className={cn("min-h-0 py-0 text-xs", !compact && "mt-0.5")} /> : null;

  return (
    <div
      data-yunui="agent-job-card"
      data-status={status}
      aria-label={typeof title === "string" ? title : undefined}
      className={cn(!compact && "overflow-hidden rounded-2xl border border-border bg-card text-card-foreground", className)}
    >
      {compact ? (
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">{status_}</div>
          {stop}
        </div>
      ) : (
        <div className="flex items-center gap-3 px-3 py-2.5">
          <IconTile size={32}>{tileIcon}</IconTile>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{title}</p>
            {status_}
          </div>
          {stop}
        </div>
      )}
      {running && total > 0 && (
        <div className={cn(compact ? "pt-1.5" : "px-3 pb-2")}>
          <Progress value={pct} className="h-1 bg-foreground/10" aria-label={progress ?? "Progress"} />
        </div>
      )}
      {steps.length > 0 && (
        <div className={cn(compact ? "mt-1 -ml-1.5 max-h-48 overflow-y-auto" : "border-t border-border px-2 py-1.5")}>
          <AgentTimeline blocks={[...steps]} active={running} defaultOpen={running} labels={{ ...timelineLabels, summary }} />
        </div>
      )}
      {result != null && <div className={cn(!compact && "border-t border-border p-2")}>{result}</div>}
    </div>
  );
}
