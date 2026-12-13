"use client";

import * as React from "react";
import { cn } from "../lib/cn";
import { Input } from "../primitives";
import { Switch } from "../primitives/switch";

export interface QuotaLimit {
  id: string;
  /** Accessible name of the field (there is no visible label: the placeholder shows the default). */
  ariaLabel: string;
  /** The person's own limit; `null` = use the default. */
  value: number | null;
  /** The default, shown greyed when `value` is empty. */
  placeholder?: string;
  min?: number;
  step?: number;
  /** Called on blur with the new value (`null` when emptied). */
  onCommit: (value: number | null) => void;
}

export interface QuotaRowProps {
  name: React.ReactNode;
  /** Secondary line: email, usage today. */
  subtitle?: React.ReactNode;
  /** Chips after the name ("own key"). */
  badges?: React.ReactNode;
  limits?: readonly QuotaLimit[];
  blocked?: boolean;
  /** Pause / resume. The switch shows only when given. */
  onBlockedChange?: (blocked: boolean) => void;
  /** Accessible name of the switch. Default "Pause". */
  blockLabel?: string;
  /** The word beside the switch. Default "Pause". */
  blockText?: React.ReactNode;
  className?: string;
}

/** One person's quota line: who they are, their per-day limits (blank = the default) and a pause switch. */
export function QuotaRow({ name, subtitle, badges, limits = [], blocked, onBlockedChange, blockLabel, blockText, className }: QuotaRowProps) {
  return (
    <div data-yunui="quota-row" data-blocked={blocked || undefined} className={cn("flex flex-wrap items-center gap-3 py-2.5", blocked && "opacity-80", className)}>
      <div className="min-w-0 flex-1 basis-48">
        <p className="flex items-center gap-2 truncate text-sm font-medium">
          <span className="truncate">{name}</span>
          {badges}
        </p>
        {subtitle != null && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {limits.map((l) => (
        <Input
          key={l.id}
          type="number"
          min={l.min ?? 0}
          step={l.step}
          defaultValue={l.value ?? ""}
          placeholder={l.placeholder}
          aria-label={l.ariaLabel}
          className="h-8 w-20"
          onBlur={(e) => l.onCommit(e.target.value === "" ? null : Number(e.target.value))}
        />
      ))}
      {onBlockedChange && (
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {blockText ?? "Pause"}
          <Switch label={blockLabel ?? "Pause"} checked={!!blocked} onCheckedChange={onBlockedChange} />
        </span>
      )}
    </div>
  );
}
