"use client";

import * as React from "react";
import { cn } from "../lib/cn";

export interface RankedListItem {
  id: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Chips between the name and the value. */
  badges?: React.ReactNode;
  /** Right-aligned figure ("12 calls · 3K tokens"). */
  value?: React.ReactNode;
}

export interface RankedListProps {
  items: readonly RankedListItem[];
  /** Accessible name of the list. */
  ariaLabel?: string;
  /** Shown when `items` is empty. */
  empty?: React.ReactNode;
  className?: string;
}

/** A numbered, divided ranking ("top users"): rank, title and subtitle, badges, value. */
export function RankedList({ items, ariaLabel, empty, className }: RankedListProps) {
  if (!items.length) return empty != null ? <div className="py-3 text-sm text-muted-foreground">{empty}</div> : null;
  return (
    <ol data-yunui="ranked-list" aria-label={ariaLabel} className={cn("flex flex-col divide-y divide-border", className)}>
      {items.map((it, i) => (
        <li key={it.id} className="flex items-center gap-3 py-2 text-sm">
          <span aria-hidden className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate">{it.title}</span>
            {it.subtitle != null && <span className="block truncate text-xs text-muted-foreground">{it.subtitle}</span>}
          </span>
          {it.badges}
          {it.value != null && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{it.value}</span>}
        </li>
      ))}
    </ol>
  );
}
