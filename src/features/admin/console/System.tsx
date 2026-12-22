"use client";

import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { useTranslations } from "next-intl";
import { ago, fmtDate, useAdmin } from "./api";
import { KV, Panel, Section } from "./parts";

interface System {
  build: { sha: string | null; time: string | null; node: string; uptimeS: number; env: string };
  db: { ok: boolean; error: string | null; ms: number; applied: number; shipped: number; lastShipped: string | null; lastApplied: number | null };
  gateway: { ok: boolean; base: string; roles: { role: string; model: string | null; label: string | null; source: string; hint?: string; fallback?: string }[]; error?: string; checking?: boolean };
  calendar: {
    byProvider: { provider: string; n: number; failing: number; lastSync: number | null }[];
    errors: { id: string; label: string; provider: string; error: string | null; lastSync: number | null; email: string }[];
  };
  jobs: { counts: Record<string, number>; running: { id: string; title: string; kind: string; progress: number; updatedAt: number; email: string }[] };
  logs: { at: number; level: "error" | "warn"; text: string }[];
}

const ROLE_KEYS = ["chat", "fast", "vision", "embedding", "image", "transcription", "speech"] as const;
type RoleKey = (typeof ROLE_KEYS)[number];

export function SystemSection() {
  const t = useTranslations("admin");
  const { data: d, error, loading, reload } = useAdmin<System>("/api/admin/system");
  /** a role note the server could not resolve still arrives as a catalogue key ("roles.*"): show the plain fallback instead */
  const note = (v?: string) => (v && !v.startsWith("roles.") ? v : t("system.gateway.noModel"));
  const up = (s: number) =>
    s < 3600 ? t("common.span.minutes", { n: Math.round(s / 60) }) : s < 86_400 ? t("common.span.hours", { n: (s / 3600).toFixed(1) }) : t("common.span.days", { n: (s / 86_400).toFixed(1) });
  return (
    <Section title={t("nav.system")} description={t("system.description")} onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title={t("system.deploy.title")}>
              <div className="px-4 py-2">
                <KV k={t("system.deploy.version")} v={d.build.sha ? d.build.sha.slice(0, 7) : t("common.unknown")} mono />
                <KV k={t("system.deploy.built")} v={fmtDate(d.build.time)} />
                <KV k={t("system.deploy.uptime")} v={up(d.build.uptimeS)} />
                <KV k="Node" v={d.build.node} mono />
                <KV k={t("system.deploy.mode")} v={d.build.env} mono />
              </div>
            </Panel>
            <Panel title={t("system.db.title")} actions={d.db.ok ? <Badge variant="secondary">{t("system.db.ok")}</Badge> : <Badge variant="destructive">{t("system.db.down")}</Badge>}>
              <div className="px-4 py-2">
                <KV k={t("system.db.response")} v={`${d.db.ms} ms`} />
                <KV k={t("system.db.applied")} v={`${d.db.applied} ／ ${d.db.shipped || "?"}`} />
                <KV k={t("system.db.latest")} v={d.db.lastShipped ?? "—"} mono />
                {d.db.applied < d.db.shipped && <p className="py-1.5 text-sm text-warning">{t("system.db.pending", { n: d.db.shipped - d.db.applied })}</p>}
                {d.db.error && <p className="py-1.5 font-mono text-xs text-error">{d.db.error}</p>}
              </div>
            </Panel>
          </div>
          <Panel
            title={t("system.gateway.title")}
            description={d.gateway.base}
            actions={
              d.gateway.checking ? (
                <Badge variant="outline">{t("system.gateway.checking")}</Badge>
              ) : d.gateway.ok ? (
                <Badge variant="secondary">{t("system.gateway.ok")}</Badge>
              ) : (
                <Badge variant="destructive">{t("system.gateway.none")}</Badge>
              )
            }
          >
            {d.gateway.error && <p className="px-4 pt-3 font-mono text-xs text-error">{d.gateway.error}</p>}
            {d.gateway.checking && <p className="px-4 py-4 text-sm text-muted-foreground">{t("system.gateway.checkingText")}</p>}
            <ul className="divide-y divide-border">
              {d.gateway.roles.map((r) => (
                <li key={r.role} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
                  <span className="shrink-0">{(ROLE_KEYS as readonly string[]).includes(r.role) ? t(`system.gateway.roles.${r.role as RoleKey}`) : r.role}</span>
                  <span className="min-w-0 truncate text-right text-muted-foreground">
                    {r.model ? (r.source === "env" ? t("system.gateway.envModel", { label: r.label ?? r.model }) : (r.label ?? r.model)) : note(r.fallback ?? r.hint)}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title={t("system.calendar.title")}>
              <div className="px-4 py-2">
                {d.calendar.byProvider.length === 0 && <p className="py-2 text-sm text-muted-foreground">{t("system.calendar.none")}</p>}
                {d.calendar.byProvider.map((c) => (
                  <KV
                    key={c.provider}
                    k={c.provider === "google" ? t("system.calendar.google") : t("system.calendar.caldav")}
                    v={t("system.calendar.summary", {
                      n: c.n,
                      status: c.failing ? t("system.calendar.failing", { n: c.failing }) : t("system.calendar.ok"),
                      ago: ago(c.lastSync),
                    })}
                  />
                ))}
              </div>
              {d.calendar.errors.length > 0 && (
                <ul className="divide-y divide-border border-t border-border">
                  {d.calendar.errors.map((e) => (
                    <li key={e.id} className="px-4 py-2.5">
                      <p className="truncate text-sm">
                        {e.label} <span className="text-muted-foreground">· {e.email}</span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-error">{e.error}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title={t("system.jobs.title")} description={t("system.jobs.desc")}>
              <div className="px-4 py-2">
                <KV k={t("system.jobs.running")} v={d.jobs.counts.running ?? 0} />
                <KV k={t("system.jobs.done")} v={d.jobs.counts.done ?? 0} />
                <KV k={t("system.jobs.failed")} v={d.jobs.counts.failed ?? 0} />
                <KV k={t("system.jobs.stopped")} v={d.jobs.counts.cancelled ?? 0} />
              </div>
              {d.jobs.running.length > 0 && (
                <ul className="divide-y divide-border border-t border-border">
                  {d.jobs.running.map((j) => (
                    <li key={j.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 truncate">
                        {j.title} <span className="text-muted-foreground">· {j.email}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("system.jobs.progress", { pct: Math.round(j.progress * 100), ago: ago(j.updatedAt) })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
          <Panel title={t("system.logs.title")} description={t("system.logs.desc")}>
            {d.logs.length ? (
              <div className="max-h-96 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("system.logs.time")}</TableHead>
                      <TableHead>{t("system.logs.level")}</TableHead>
                      <TableHead>{t("system.logs.message")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.logs.map((l, i) => (
                      <TableRow key={i}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(l.at)}</TableCell>
                        <TableCell>{l.level === "error" ? <Badge variant="destructive">{t("system.logs.error")}</Badge> : <Badge variant="outline">{t("system.logs.warn")}</Badge>}</TableCell>
                        <TableCell className="font-mono text-xs break-all">{l.text}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("system.logs.empty")}</p>
            )}
          </Panel>
        </>
      )}
    </Section>
  );
}
