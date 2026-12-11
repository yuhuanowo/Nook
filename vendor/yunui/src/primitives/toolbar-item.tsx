"use client";

import * as React from "react";
import { cn } from "../lib/cn";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./index";

export interface ToolbarItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    /** Leading icon (16–18px Lucide icons fit). */
    icon?: React.ReactNode;
    /** Accessible name; shown as text when `showLabel`, otherwise as a tooltip. */
    label: string;
    /** Render the label as text next to the icon (a segment) instead of icon-only. */
    showLabel?: boolean;
    /** Toggle / current state — the held hover surface, plus `aria-pressed`. */
    pressed?: boolean;
    /**
     * The one primary action of a toolbar (Start, Sign up): a solid foreground
     * pill, the same treatment as the Navbar's call to action.
     */
    emphasis?: boolean;
    /** Tooltip side for icon-only items. */
    tooltipSide?: "top" | "bottom" | "left" | "right";
}

/**
 * The control that lives inside a `Toolbar`: a 36px full-round item — icon-only
 * with a tooltip, or icon + label as a segment. Every item in a bar shares the
 * same height, radius and states, so mixed bars (tools, modes, a primary
 * action) read as one object.
 */
export const ToolbarItem = React.forwardRef<HTMLButtonElement, ToolbarItemProps>(
    ({ icon, label, showLabel = false, pressed, emphasis = false, tooltipSide = "top", className, type, children, ...props }, ref) => {
        const button = (
            <button
                ref={ref}
                type={type ?? "button"}
                aria-label={showLabel ? undefined : label}
                aria-pressed={pressed}
                className={cn(
                    "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-medium whitespace-nowrap outline-none transition-colors duration-150",
                    "focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                    showLabel || children ? "px-3.5" : "w-9",
                    emphasis
                        ? "bg-foreground text-background hover:bg-foreground/90"
                        : pressed
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    "[&_svg]:size-[18px] [&_svg]:shrink-0",
                    className,
                )}
                {...props}
            >
                {icon}
                {showLabel && <span>{label}</span>}
                {children}
            </button>
        );
        if (showLabel || children) return button;
        return (
            <TooltipProvider delayDuration={300}>
                <Tooltip>
                    <TooltipTrigger asChild>{button}</TooltipTrigger>
                    <TooltipContent side={tooltipSide}>{label}</TooltipContent>
                </Tooltip>
            </TooltipProvider>
        );
    },
);
ToolbarItem.displayName = "ToolbarItem";
