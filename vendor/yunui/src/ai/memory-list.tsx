"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { cn } from "../lib/cn";
import { IconButton } from "../primitives";

export interface MemoryItemProps {
  /** The remembered sentence: the row's primary text. */
  value: React.ReactNode;
  /** A short label for what it is about ("Study needs"): first part of the quiet line under the sentence. */
  title?: React.ReactNode;
  /** What kind of memory, as plain text in the quiet line. Prefer grouping rows with `MemoryGroup`. */
  kind?: React.ReactNode;
  /** More for the quiet line (a date, progress). */
  meta?: React.ReactNode;
  /** Forget it. The button shows only when given. */
  onForget?: () => void;
  /** Accessible name of the forget button. Default "Forget". */
  forgetLabel?: string;
  className?: string;
}

/**
 * One thing an assistant remembers about the user: the sentence, one quiet line under it, and a
 * small button to forget it (shown on hover or focus with a mouse, always on touch screens).
 */
export function MemoryItem({ value, title, kind, meta, onForget, forgetLabel, className }: MemoryItemProps) {
  const quiet = [kind, title, meta].filter((x) => x != null && x !== "" && x !== false);
  return (
    <div data-yunui="memory-item" className={cn("group/memory flex items-center gap-3 py-3 text-sm", className)}>
      <div className="min-w-0 flex-1">
        <div className="leading-6 break-words">{value}</div>
        {quiet.length > 0 && (
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground break-words">
            {quiet.map((x, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span aria-hidden> · </span>}
                {x}
              </React.Fragment>
            ))}
          </p>
        )}
      </div>
      {onForget && (
        <IconButton
          label={forgetLabel ?? "Forget"}
          icon={<Trash2 className="size-4" />}
          onClick={onForget}
          // hover:-capable pointers see it on hover/focus; touch screens always do
          className="size-8 shrink-0 p-0 grid place-items-center text-muted-foreground hover:bg-danger/10 hover:text-danger [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/memory:opacity-100 [@media(hover:hover)]:group-focus-within/memory:opacity-100 focus-visible:opacity-100"
        />
      )}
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

export interface MemoryGroupProps {
  /** The section label ("Preferences", "Goals"). */
  label: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

/** A small labelled section of `MemoryItem`s, so the kind is said once instead of on every row. */
export function MemoryGroup({ label, children, className }: MemoryGroupProps) {
  const id = React.useId();
  return (
    <section data-yunui="memory-group" aria-labelledby={id} className={cn("pt-4 first:pt-3.5", className)}>
      <h4 id={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </h4>
      <MemoryList>{children}</MemoryList>
    </section>
  );
}
