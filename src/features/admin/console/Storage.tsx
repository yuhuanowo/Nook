"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Progress, SegmentedSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { StatCard } from "@yuhuanowo/yunui/patterns";
import { FileText, HardDrive, TriangleAlert } from "lucide-react";
import { act, ago, fmtBytes, fmtDate, useAdmin } from "./api";
import { Panel, Section } from "./parts";
import { SiteScenesPanel } from "./SiteScenes";

interface Storage {
  files: { id: string; userId: string; email: string; name: string; kind: string; size: number; status: string; error: string | null; pages: number; engines: string[]; createdAt: number }[];
  jobs: { id: string; email: string; title: string; status: string; error: string | null; progress: number; updatedAt: number }[];
  perUser: { userId: string; email: string; bytes: number; n: number; limit: number }[];
  total: { bytes: number; count: number; perUserLimit: number };
}

const KIND_KEYS = ["pdf", "slides", "doc", "image", "audio", "text"] as const;
type KindKey = (typeof KIND_KEYS)[number];
const ENGINE_KEYS = ["local", "model"] as const;
type EngineKey = (typeof ENGINE_KEYS)[number];
const STATUS: Record<string, { key: "ready" | "processing" | "failed"; variant: "secondary" | "outline" | "destructive" }> = {
  ready: { key: "ready", variant: "secondary" },
  processing: { key: "processing", variant: "outline" },
  failed: { key: "failed", variant: "destructive" },
};

export function StorageSection() {
  const t = useTranslations("admin");
  const [sort, setSort] = useState<"created" | "size">("created");
  const { data: d, error, loading, reload } = useAdmin<Storage>(`/api/admin/storage?sort=${sort}`);
  const run = async (body: unknown, ok: string) => (await act("/api/admin/storage", body, ok)) && reload();
  const kind = (k: string) => ((KIND_KEYS as readonly string[]).includes(k) ? t(`storage.kind.${k as KindKey}`) : k);
  return (
    <Section title={t("nav.storage")} description={t("storage.description")} onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard
              compact
              valueFirst
              icon={HardDrive}
              label={t("storage.stats.used")}
              value={fmtBytes(d.total.bytes)}
              subtext={t("storage.stats.limit", { size: fmtBytes(d.total.perUserLimit) })}
            />
            <StatCard compact valueFirst icon={FileText} label={t("storage.stats.files")} value={d.total.count} />
            <StatCard compact valueFirst icon={TriangleAlert} label={t("storage.stats.stuck")} value={d.jobs.length} />
          </div>
          <SiteScenesPanel />
          <Panel title={t("storage.perUser.title")}>
            {d.perUser.length ? (
              <ul className="divide-y divide-border">
                {d.perUser.map((u) => (
                  <li key={u.userId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5">
                    <span className="min-w-0 truncate text-sm sm:w-48 sm:shrink-0">{u.email}</span>
                    <Progress
                      value={u.bytes > 0 ? Math.min(100, Math.max(2, (u.bytes / u.limit) * 100)) : 0}
                      className="h-1.5 min-w-24 flex-1"
                      aria-label={t("storage.perUser.aria", { email: u.email })}
                    />
                    <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:w-36">{t("storage.perUser.meta", { size: fmtBytes(u.bytes), n: u.n })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("storage.perUser.empty")}</p>
            )}
          </Panel>
          {d.jobs.length > 0 && (
            <Panel title={t("storage.jobs.title")} description={t("storage.jobs.desc")}>
              <ul className="divide-y divide-border">
                {d.jobs.map((j) => (
                  <li key={j.id} className="px-4 py-2.5">
                    <p className="truncate text-sm">
                      {j.title} <span className="text-muted-foreground">· {j.email}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {j.status === "failed" ? (j.error ?? t("storage.jobs.failed")) : t("storage.jobs.stuck", { pct: Math.round(j.progress * 100) })} · {ago(j.updatedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel
            title={t("storage.files.title")}
            actions={
              <SegmentedSelect
                options={[
                  { value: "created", label: t("storage.files.newest") },
                  { value: "size", label: t("storage.files.largest") },
                ]}
                value={sort}
                onChange={(v) => setSort(v as "created" | "size")}
              />
            }
          >
            {d.files.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("storage.files.file")}</TableHead>
                      <TableHead>{t("storage.files.owner")}</TableHead>
                      <TableHead>{t("storage.files.status")}</TableHead>
                      <TableHead align="right">{t("storage.files.size")}</TableHead>
                      <TableHead>{t("storage.files.uploaded")}</TableHead>
                      <TableHead align="right"> </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.files.map((f) => (
                      <TableRow key={f.id} data-file={f.name}>
                        <TableCell>
                          <p className="max-w-64 truncate font-medium">{f.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {f.engines.length
                              ? t("storage.metaEngines", {
                                  kind: kind(f.kind),
                                  pages: f.pages,
                                  engines: f.engines.map((e) => ((ENGINE_KEYS as readonly string[]).includes(e) ? t(`storage.engine.${e as EngineKey}`) : e)).join(t("common.listSep")),
                                })
                              : t("storage.meta", { kind: kind(f.kind), pages: f.pages })}
                          </p>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{f.email}</TableCell>
                        <TableCell>
                          <Badge variant={STATUS[f.status]?.variant ?? "outline"} title={f.error ?? undefined}>
                            {STATUS[f.status] ? t(`storage.status.${STATUS[f.status].key}`) : f.status}
                          </Badge>
                        </TableCell>
                        <TableCell align="right" className="tabular-nums">
                          {fmtBytes(f.size)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(f.createdAt)}</TableCell>
                        <TableCell align="right" className="whitespace-nowrap">
                          {f.status !== "ready" && (
                            <Button size="sm" variant="ghost" onClick={() => void run({ action: "retry", fileId: f.id }, t("storage.files.retried"))}>
                              {t("storage.files.retry")}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => confirm(t("storage.files.confirmDelete", { name: f.name })) && void run({ action: "delete", fileId: f.id }, t("storage.files.deleted"))}
                          >
                            {t("storage.files.delete")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("storage.files.empty")}</p>
            )}
          </Panel>
        </>
      )}
    </Section>
  );
}
