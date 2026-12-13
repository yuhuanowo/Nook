"use client";

import { type ReactNode } from "react";
import { cn } from "../lib/cn";

// =====================================================
// SETTING ROW
// One labelled row in a settings / preferences list: a title, an optional
// description, and a trailing control slot (a Switch, Select, button…). Stack
// several — the bottom border divides them and the last one drops it.
// =====================================================

export interface SettingRowProps {
    title: ReactNode;
    description?: ReactNode;
    /** The trailing control (e.g. a `<Switch>`). */
    control?: ReactNode;
    /** On narrow screens, put the control under the text instead of squeezing the description beside it. */
    stack?: boolean;
    className?: string;
}

export function SettingRow({ title, description, control, stack = false, className }: SettingRowProps) {
    return (
        <div
            className={cn(
                "flex items-center justify-between gap-4 py-3 border-b border-border last:border-0",
                stack && "max-sm:flex-col max-sm:items-stretch max-sm:gap-2.5",
                className,
            )}
        >
            <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{title}</div>
                {description && (
                    <div className="text-xs text-(--text-tertiary) mt-0.5 leading-relaxed whitespace-normal wrap-break-word">
                        {description}
                    </div>
                )}
            </div>
            {control != null && (
                <div className={cn("shrink-0", stack && "max-sm:shrink max-sm:self-start")}>{control}</div>
            )}
        </div>
    );
}

// =====================================================
// SETTINGS GROUP
// A titled card of SettingRows (the grouped look of iOS / macOS settings): a
// small heading above, the rows inside one rounded surface divided by hairlines,
// and an optional footnote below. Non-row content (a grid of choices, a form)
// can sit inside too; give it its own vertical padding.
// =====================================================

export interface SettingsGroupProps {
    /** Small heading above the card. */
    title?: ReactNode;
    /** Footnote under the card (what these settings do, a caveat…). */
    footer?: ReactNode;
    /** Shown on the right of the heading (a reset link, a count…). */
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}

export function SettingsGroup({ title, footer, action, children, className }: SettingsGroupProps) {
    return (
        <section className={cn("flex flex-col gap-2", className)}>
            {(title != null || action != null) && (
                <div className="flex min-h-6 items-end justify-between gap-3 px-1">
                    {title != null && <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>}
                    {action}
                </div>
            )}
            <div className="flex-1 rounded-2xl border border-border bg-muted/30 px-4">{children}</div>
            {footer != null && <p className="px-1 text-xs leading-relaxed text-(--text-tertiary)">{footer}</p>}
        </section>
    );
}
