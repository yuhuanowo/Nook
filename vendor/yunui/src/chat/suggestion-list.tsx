"use client";

import * as React from "react";
import { cn } from "../lib/cn";

/**
 * The list of tappable follow-up lines under an answer (and the starter suggestions
 * of an empty chat): one line per suggestion with a reply arrow, a hairline between.
 * Shared by `StreamingText` and `ChatEmptyState` so they read as one thing.
 */
export function SuggestionList({ items, onPick, idBase, className }: { items: readonly string[]; onPick?: (text: string, index: number) => void; idBase: string; className?: string }) {
  return (
    <div className={cn("flex flex-col", className)}>
      {items.map((text, index) => (
        <button
          key={`${idBase}-${index}`}
          type="button"
          disabled={!onPick}
          onClick={() => onPick?.(text, index)}
          className="-mx-1.5 flex min-h-8 items-center gap-2 rounded-md border-b border-border px-1.5 py-1.5 text-left text-[12.5px] text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-muted-foreground" aria-hidden="true">
            <path d="M9 10l-5 5 5 5" />
            <path d="M20 4v7a4 4 0 0 1-4 4H4" />
          </svg>
          {text}
        </button>
      ))}
    </div>
  );
}
