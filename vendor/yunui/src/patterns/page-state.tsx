"use client";

import { type ElementType, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "../lib/cn";
import { Button, Spinner } from "../index";

interface PageLoadingStateProps {
    /** Optional text shown beside the spinner. */
    message?: string;
    /** Less vertical room, for a loading line inside a panel or settings group. */
    compact?: boolean;
}

/** Centered in-page loading state (spinner + optional message). */
export function PageLoadingState({ message, compact }: PageLoadingStateProps) {
    return (
        <div className={cn("flex items-center justify-center", compact ? "py-5" : "py-16")}>
            <Spinner size={compact ? "md" : "lg"} />
            {message && <span className="ml-3 text-muted-foreground">{message}</span>}
        </div>
    );
}

interface PageErrorStateProps {
    /** Error message to display. */
    message: string;
    /** When provided, shows a retry button that calls this. */
    onRetry?: () => void;
    /** Label for the retry button. @defaultValue "Retry" */
    retryLabel?: string;
    /** Less vertical room, for an error inside a panel or settings group. */
    compact?: boolean;
}

/** Centered, compact in-page error state with an optional retry action. */
export function PageErrorState({ message, onRetry, retryLabel = "Retry", compact }: PageErrorStateProps) {
    return (
        <div
            role="alert"
            className={cn("mx-auto flex w-full max-w-sm flex-col items-center justify-center px-4 text-center", compact ? "py-5" : "py-12")}
        >
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-error-soft">
                <AlertCircle size={20} className="text-error" aria-hidden="true" />
            </span>
            <div className="max-w-full text-sm font-medium leading-6 text-foreground">{message}</div>
            {onRetry && (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onRetry}
                    className="mt-4 min-w-20"
                >
                    {retryLabel}
                </Button>
            )}
        </div>
    );
}

interface PageEmptyStateProps {
    /** Optional icon component shown above the title. */
    icon?: ElementType;
    /** Heading text. */
    title: string;
    /** Supporting text below the title. */
    description?: string;
    /** Action slot (e.g. a button) below the text. */
    action?: ReactNode;
    /** Less vertical room, for an empty line inside a panel or settings group. */
    compact?: boolean;
}

/** Centered in-page empty state with an icon, title, description, and optional action. */
export function PageEmptyState({ icon: Icon, title, description, action, compact }: PageEmptyStateProps) {
    return (
        <div className={cn("flex flex-col items-center justify-center text-center", compact ? "py-5" : "py-16")}>
            {/* every icon in YunUI sits in a rounded-square tile */}
            {Icon && (
                <span className={cn("mb-3 flex items-center justify-center rounded-xl bg-tile text-muted-foreground", compact ? "size-9" : "size-11")}>
                    <Icon size={compact ? 18 : 22} aria-hidden="true" />
                </span>
            )}
            <div className="font-medium mb-1">{title}</div>
            {description && <div className="text-caption">{description}</div>}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
