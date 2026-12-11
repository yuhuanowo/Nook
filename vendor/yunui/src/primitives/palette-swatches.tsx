"use client";

import * as React from "react";
import { cn } from "../lib/cn";
import { YUNUI_PALETTES, type YunUIPalette } from "../lib/theme";

export interface PaletteSwatchesProps {
    /** The selected palette. */
    value: YunUIPalette | null | undefined;
    /** Called with the palette the reader picked. */
    onChange: (palette: YunUIPalette) => void;
    /** Which palettes to offer (defaults to all 24). */
    palettes?: readonly YunUIPalette[];
    /** Accessible name for the group, e.g. "Accent color". */
    label: string;
    /** Per-swatch names for assistive tech; defaults to the palette id. */
    names?: Partial<Record<YunUIPalette, string>>;
    /** Swatch diameter. */
    size?: "sm" | "md";
    className?: string;
}

/**
 * A row of round color swatches for picking one of YunUI's runtime palettes —
 * the same control the showcase uses for live theming. A radio group: arrow keys
 * move and select, the chosen swatch takes the foreground ring.
 */
export function PaletteSwatches({ value, onChange, palettes = YUNUI_PALETTES, label, names, size = "md", className }: PaletteSwatchesProps) {
    const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
    const current = Math.max(0, palettes.findIndex((p) => p === value));
    const move = (to: number) => {
        const i = (to + palettes.length) % palettes.length;
        onChange(palettes[i]);
        refs.current[i]?.focus();
    };
    return (
        <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
            {palettes.map((p, i) => {
                const on = p === value;
                return (
                    <button
                        key={p}
                        ref={(el) => {
                            refs.current[i] = el;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={names?.[p] ?? p}
                        title={names?.[p] ?? p}
                        tabIndex={i === current ? 0 : -1}
                        onClick={() => onChange(p)}
                        onKeyDown={(e) => {
                            if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), move(i + 1));
                            if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), move(i - 1));
                        }}
                        className={cn(
                            "shrink-0 rounded-full border-2 transition-transform duration-150 outline-none hover:scale-110",
                            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                            size === "sm" ? "size-5" : "size-6",
                            on ? "scale-110 border-foreground" : "border-border",
                        )}
                        style={{ background: `var(--scheme-${p}-600)` }}
                    />
                );
            })}
        </div>
    );
}
