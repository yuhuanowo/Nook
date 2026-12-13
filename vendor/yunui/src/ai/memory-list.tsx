"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { cn } from "../lib/cn";
import { IconButton } from "../primitives";

export interface MemoryItemProps {
  /** What kind of memory ("Fact", "Goal"): a small badge before the title. */
  kind?: React.ReactNode;
  /** The key or heading line (muted, small). */
  title: React.ReactNode;
  /** The remembered content. */
  value: React.ReactNode;
  /** A muted line under it (a date, progress). */
  meta?: React.ReactNode;
  /** Forget it. The button shows only when given. */
  onForget?: () => void;
  /** Accessible name of the forget button. Default "Forget". */
  forgetLabel?: string;
  className?: string;
}

/** One thing an assistant remembers about the user: kind, key, value, and a way to forget it. */
export function MemoryItem({ kind, title, value, meta, onForget, forgetLabel, className }: MemoryItemProps) {
  return (
    <div data-yunui="memory-item" className={cn("flex items-start gap-2 py-2.5 text-sm", className)}>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {kind != null && <span className="inline-flex items-center rounded-full border border-border px-1.5 text-[10px] leading-4">{kind}</span>}
          <span className="min-w-0 truncate">{title}</span>
        </p>
        <div className="break-words">{value}</div>
        {meta != null && <p className="text-xs text-muted-foreground">{meta}</p>}
      </div>
      {onForget && <IconButton label={forgetLabel ?? "Forget"} icon={<Trash2 />} onClick={onForget} />}
    </div>
  );
}

export interface MemoryListProps {
  children?: React.ReactNode;
  /** Shown instead of the list when there are no children. */
  empty?: React.ReactNode;
  /** Accessible name of the list. */
  ariaLabel?: string;
  className?: string;
}

/** A divided list of `MemoryItem`s, with an empty line. */
export function MemoryList({ children, empty, ariaLabel, className }: MemoryListProps) {
  const items = React.Children.toArray(children);
  if (!items.length) return empty != null ? <div data-yunui="memory-list-empty" className="py-3 text-sm text-muted-foreground">{empty}</div> : null;
  return (
    <ul data-yunui="memory-list" aria-label={ariaLabel} className={cn("divide-y divide-border", className)}>
      {items.map((c, i) => (
        <li key={React.isValidElement(c) && c.key != null ? c.key : i}>{c}</li>
      ))}
    </ul>
  );
}
