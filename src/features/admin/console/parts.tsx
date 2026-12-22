"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, Skeleton } from "@yuhuanowo/yunui";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { IconTile } from "@yuhuanowo/yunui/patterns";

/** One section's frame: title, description, a refresh button, and its loading / error states. */
export function Section({
  title,
  description,
  onReload,
  loading,
  error,
  ready,
  actions,
  children,
}: {
  title: string;
  description?: string;
  onReload?: () => void;
  loading?: boolean;
  error?: string | null;
  ready: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("admin");
  return (
    <section className="flex flex-col gap-5" aria-busy={loading || undefined}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          {onReload && (
            <Button size="sm" variant="ghost" className="whitespace-nowrap" onClick={onReload} disabled={loading}>
              <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />
              {t("common.refresh")}
            </Button>
          )}
        </div>
      </header>
      {error && !ready ? (
        <EmptyState
          icon={
            <IconTile size={44}>
              <TriangleAlert />
            </IconTile>
          }
          title={t("common.loadFailed")}
          description={error}
        />
      ) : !ready ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** A titled card holding a table or list. */
export function Panel({ title, description, actions, children, className }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`card overflow-hidden ${className ?? ""}`}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

/** A small key–value row. */
export function KV({ k, v, mono }: { k: string; v: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{k}</span>
      <span className={`min-w-0 truncate text-right ${mono ? "font-mono text-xs" : ""}`}>{v}</span>
    </div>
  );
}
