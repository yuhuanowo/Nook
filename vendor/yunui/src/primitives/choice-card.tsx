"use client";

import * as React from "react";
import { cn } from "../lib/cn";

export interface ChoiceCardProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
    /** Whether this option is the current choice (sets `aria-pressed`). */
    selected?: boolean;
    /** Preview shown edge-to-edge at the top — an image, a swatch, a sample. */
    media?: React.ReactNode;
    /** Option name. */
    title: React.ReactNode;
    /** Optional secondary line (credit, note, size…). */
    description?: React.ReactNode;
}

/**
 * A selectable card for visual choices — a background, a theme, a font — where
 * the option is best judged by its preview. It is a real button: Space/Enter
 * select it, and the selected card takes the full-strength foreground outline
 * (the same language as SegmentedSelect and `.btn-primary`).
 */
export const ChoiceCard = React.forwardRef<HTMLButtonElement, ChoiceCardProps>(
    ({ selected = false, media, title, description, className, type, ...props }, ref) => (
        <button
            ref={ref}
            type={type ?? "button"}
            aria-pressed={selected}
            className={cn(
                "card card-interactive group block h-full w-full overflow-hidden p-0 text-left outline-none",
                "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                selected && "border-foreground",
                className,
            )}
            {...props}
        >
            {media != null && (
                <span className="block overflow-hidden bg-muted/50 [&>img]:block [&>img]:w-full">{media}</span>
            )}
            <span className="block px-3 py-2">
                <span className="line-clamp-2 text-sm font-medium text-foreground">{title}</span>
                {description != null && (
                    <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{description}</span>
                )}
            </span>
        </button>
    ),
);
ChoiceCard.displayName = "ChoiceCard";
