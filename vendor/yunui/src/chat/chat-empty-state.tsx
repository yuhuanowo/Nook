"use client";

import * as React from "react";
import { useId } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "../lib/cn";
import { SuggestionList } from "./suggestion-list";

export interface ChatEmptyStateProps {
  /** Who is speaking: the assistant's mark (e.g. a model avatar). A rounded-square sparkle tile by default, the same one `ChatMessage` uses. */
  avatar?: React.ReactNode;
  /** The greeting. */
  title: React.ReactNode;
  /** A line under it (what the assistant knows, what it can do). */
  subtitle?: React.ReactNode;
  /** Starter prompts; each is one tappable line, styled like `StreamingText` follow-ups. */
  suggestions?: readonly string[];
  onSuggest?: (text: string, index: number) => void;
  labels?: {
    /** Accessible name of the suggestions group. Default "Suggestions". */
    suggestions?: string;
  };
  className?: string;
}

/**
 * The first screen of a conversation: the assistant says hello and offers a few
 * ways to start. It lines up with the assistant rows below it (same avatar
 * column), so the first answer continues the same column.
 */
export function ChatEmptyState({ avatar, title, subtitle, suggestions = [], onSuggest, labels, className }: ChatEmptyStateProps) {
  const id = useId();
  return (
    <div data-yunui="chat-empty-state" className={cn("flex w-full flex-col gap-3 py-1", className)}>
      <div className="flex items-start gap-2.5">
        <div className="shrink-0">
          {avatar ?? (
            <div className="flex size-7 items-center justify-center rounded-[9px] bg-foreground text-background shadow-sm">
              <Sparkles aria-hidden className="size-3.5" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-7 text-foreground">{title}</p>
          {subtitle != null && <p className="text-[13px] text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {suggestions.length > 0 && (
        <div role="group" aria-label={labels?.suggestions ?? "Suggestions"} className="pl-[38px]">
          <SuggestionList items={suggestions} onPick={onSuggest} idBase={`${id}-suggest`} />
        </div>
      )}
    </div>
  );
}
