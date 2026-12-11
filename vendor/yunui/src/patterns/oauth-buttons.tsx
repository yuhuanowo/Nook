"use client";

import type { ReactNode } from "react";
import { cn } from "../lib/cn";

// =====================================================
// OAUTH BUTTONS
// The "or continue with" row under a sign-in form: a hairline divider with a
// label, then one round button per provider showing its brand mark. Extracted
// from Yunxin's OAuthButtons (class for class); presentation only — the host
// lists the providers it has configured and owns the redirect.
// =====================================================

export interface OAuthProvider {
    id: string;
    /** Provider name, used for the button's accessible name and tooltip. */
    name: string;
    /** Brand mark, ~20px. */
    icon: ReactNode;
    /** Shown but not clickable (e.g. not configured on this deployment). */
    disabled?: boolean;
}

export interface OAuthButtonsProps {
    providers: readonly OAuthProvider[];
    onSelect: (id: string) => void;
    /** The provider currently redirecting; every button is disabled meanwhile. */
    loadingId?: string | null;
    /** Divider text. Omit (or pass null) to drop the divider row. */
    dividerLabel?: ReactNode;
    /** Accessible name / tooltip per provider. @defaultValue name => name */
    buttonLabel?: (name: string) => string;
    className?: string;
}

const spinner = (
    <svg className="w-5 h-5 animate-spin text-muted-foreground" fill="none" viewBox="0 0 24 24" aria-hidden="true">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
);

export function OAuthButtons({ providers, onSelect, loadingId = null, dividerLabel, buttonLabel = (n) => n, className }: OAuthButtonsProps) {
    if (providers.length === 0) return null;
    return (
        <div className={cn("space-y-3", className)}>
            {dividerLabel != null && (
                // two rules with the label between them: no background patch to hide the line,
                // so it sits right on any surface (card, dialog, glass, page)
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <div className="h-px flex-1 bg-border" />
                    <span>{dividerLabel}</span>
                    <div className="h-px flex-1 bg-border" />
                </div>
            )}
            <div className="flex items-center justify-center gap-3">
                {providers.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        disabled={loadingId !== null || p.disabled}
                        onClick={() => onSelect(p.id)}
                        title={buttonLabel(p.name)}
                        aria-label={buttonLabel(p.name)}
                        aria-busy={loadingId === p.id || undefined}
                        className="w-10 h-10 flex items-center justify-center rounded-full border border-border bg-transparent transition-all duration-200 hover:scale-110 hover:bg-muted hover:shadow-md active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 disabled:hover:bg-transparent disabled:hover:shadow-none"
                    >
                        {loadingId === p.id ? spinner : p.icon}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Brand marks for the common providers (Google in colour, others in their brand colour). */
export const OAUTH_ICONS = {
    google: (
        <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </svg>
    ),
    github: (
        <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor" aria-hidden="true">
            <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.81 1.3 3.5 1 .1-.78.42-1.31.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3" />
        </svg>
    ),
    discord: (
        <svg viewBox="0 0 24 24" width={20} height={20} fill="#5865F2" aria-hidden="true">
            <path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.44.87-.61 1.25a18.27 18.27 0 0 0-5.49 0 12.64 12.64 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.89 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01l.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.36 1.22 1.99a.08.08 0 0 0 .08.03 19.84 19.84 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03zM8.02 15.33c-1.18 0-2.16-1.09-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.33-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.15-1.09-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.33-.95 2.42-2.16 2.42z" />
        </svg>
    ),
} as const;
