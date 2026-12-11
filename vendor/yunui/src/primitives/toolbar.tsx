"use client";

import * as React from "react";
import { cn } from "../lib/cn";

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
    /** Accessible name for the group of controls (required: a toolbar is a landmark-like group). */
    label: string;
    /**
     * `floating` (default) is the Navbar surface — translucent background, blur,
     * hairline border, full-round pill — for controls that sit over media or a
     * canvas. `inline` drops the surface for toolbars inside a card or header.
     */
    variant?: "floating" | "inline";
    /** Layout direction. Arrow keys follow it. */
    orientation?: "horizontal" | "vertical";
}

/**
 * A row (or column) of related controls — usually `IconButton`s — with the
 * WAI-ARIA toolbar pattern: one Tab stop, arrow keys move between controls,
 * Home/End jump to the ends.
 */
export const Toolbar = React.forwardRef<HTMLDivElement, ToolbarProps>(
    ({ label, variant = "floating", orientation = "horizontal", className, onKeyDown, children, ...props }, ref) => {
        const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
            onKeyDown?.(e);
            if (e.defaultPrevented) return;
            const next = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
            const prev = orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";
            if (![next, prev, "Home", "End"].includes(e.key)) return;
            const items = Array.from(
                e.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]), [role=button]:not([aria-disabled=true]), a[href]"),
            );
            const at = items.indexOf(document.activeElement as HTMLElement);
            if (at < 0) return;
            e.preventDefault();
            const to = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (at + (e.key === next ? 1 : -1) + items.length) % items.length;
            items[to]?.focus();
        };
        return (
            <div
                ref={ref}
                role="toolbar"
                aria-label={label}
                aria-orientation={orientation}
                onKeyDown={onKey}
                className={cn(
                    "flex items-center gap-0.5",
                    orientation === "vertical" && "flex-col",
                    // 4px + 36px items + 4px = 44px: the house control height for floating bars
                    variant === "floating" && "h-11 rounded-full border border-border bg-background/80 px-1 shadow-md backdrop-blur-xl",
                    variant === "floating" && orientation === "vertical" && "h-auto w-11 px-0 py-1",
                    className,
                )}
                {...props}
            >
                {children}
            </div>
        );
    },
);
Toolbar.displayName = "Toolbar";
