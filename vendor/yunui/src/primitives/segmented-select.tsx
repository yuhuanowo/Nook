"use client";

import { LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";

export interface SegmentedOption<T = string> {
    /** The value reported to `onChange` when selected. */
    value: T;
    /** Display text for the segment. */
    label: string;
    /** Optional native tooltip (`title`) for the segment. */
    desc?: string;
    /** Optional Lucide icon shown before the label. */
    icon?: LucideIcon;
}

interface SegmentedSelectProps<T = string> {
    /** The selectable segments. */
    options: SegmentedOption<T>[];
    /** Currently selected value (controlled). */
    value: T;
    /** Called with the chosen segment's value. */
    onChange: (value: T) => void;
    className?: string;
    /** Disable interaction and dim the control. */
    disabled?: boolean;
}

/** Inline segmented control — a row of buttons where one option is active at a time.
 *  For 2-5 always-visible choices (not a dropdown); see `Select`'s doc for "which select do I use". */
export function SegmentedSelect<T = string>({
    options,
    value,
    onChange,
    className,
    disabled = false,
}: SegmentedSelectProps<T>) {
    return (
        <div className={cn("flex gap-1 flex-wrap", className)}>
            {options.map((opt) => {
                const Icon = opt.icon;
                return (
                    <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => !disabled && onChange(opt.value)}
                        disabled={disabled}
                        aria-pressed={value === opt.value}
                        title={opt.desc}
                        className={cn(
                            "inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium border border-border rounded-lg whitespace-nowrap transition-all duration-150 ease cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                            value === opt.value
                                ? // Same language as .btn-primary: a full-strength foreground outline. The
                                  // previous accent-subtle fill matched the unselected muted fill in every
                                  // theme (identical in light), so the current choice was invisible.
                                  "text-foreground border-foreground bg-foreground/[0.06] shadow-xs hover:bg-foreground/10"
                                : "text-muted-foreground border-(--border-default) bg-muted/50 hover:text-foreground hover:border-(--border-strong) hover:bg-muted",
                            disabled && "opacity-50 cursor-not-allowed pointer-events-none",
                        )}
                    >
                        {Icon && <Icon size={14} />}
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}

interface SegmentedMultiSelectProps<T = string> {
    options: SegmentedOption<T>[];
    /** The values currently on (controlled). */
    value: T[];
    onChange: (value: T[]) => void;
    /** Accessible name for the group, e.g. "Repeat on". */
    label?: string;
    className?: string;
    disabled?: boolean;
}

/** Like `SegmentedSelect`, but any number of segments can be on (days of the week, filters). Same look as the
 *  single choice: the ones that are on take the full-strength foreground outline. */
export function SegmentedMultiSelect<T = string>({
    options,
    value,
    onChange,
    label,
    className,
    disabled = false,
}: SegmentedMultiSelectProps<T>) {
    return (
        <div role="group" aria-label={label} className={cn("flex gap-1 flex-wrap", className)}>
            {options.map((opt) => {
                const on = value.includes(opt.value);
                return (
                    <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() =>
                            !disabled && onChange(on ? value.filter((v) => v !== opt.value) : [...value, opt.value])
                        }
                        disabled={disabled}
                        aria-pressed={on}
                        title={opt.desc}
                        className={cn(
                            "inline-flex min-w-9 items-center justify-center gap-2 px-2.5 py-1.5 text-xs font-medium border rounded-lg whitespace-nowrap transition-all duration-150 ease cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                            on
                                ? "text-foreground border-foreground bg-foreground/[0.06] shadow-xs hover:bg-foreground/10"
                                : "text-muted-foreground border-(--border-default) bg-muted/50 hover:text-foreground hover:border-(--border-strong) hover:bg-muted",
                            disabled && "opacity-50 cursor-not-allowed pointer-events-none",
                        )}
                    >
                        {opt.icon && <opt.icon size={14} />}
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}
