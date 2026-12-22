"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge, ConfirmModal, FileDropzone, IconButton, Switch, toast } from "@yuhuanowo/yunui";
import { ArrowDown, ArrowUp, Package, Trash2 } from "lucide-react";
import { loadSiteScenes } from "@/engines/scene/sprite/site";
import { fmtBytes, useAdmin } from "./api";
import { Panel } from "./parts";

interface Row {
  id: string;
  names: { "zh-TW": string; en: string };
  author: string;
  pack: string;
  enabled: boolean;
  position: number;
  size: number;
  thumb: string | null;
  updatedAt: number;
}
interface Payload {
  scenes: Row[];
  limits: { scenes: number; zipBytes: number };
}

const ERRORS = [
  "noFile",
  "zipTooBig",
  "notZip",
  "tooManyFiles",
  "fileTooBig",
  "totalTooBig",
  "unsafePath",
  "encrypted",
  "unsupported",
  "corrupt",
  "bomb",
  "duplicate",
  "noManifest",
  "invalid",
  "missingFile",
  "notAPicture",
  "svg",
  "wrongSize",
  "reservedId",
  "unknownSound",
  "unusedFile",
  "tooBigImage",
  "limit",
  "stale",
  "notFound",
  "bad",
] as const;
type ErrorKey = (typeof ERRORS)[number];
const known = (c: string): c is ErrorKey => (ERRORS as readonly string[]).includes(c);

/** Content & storage → Site scenes: import a pack, switch scenes on or off, put them in order, delete them. */
export function SiteScenesPanel() {
  const t = useTranslations("admin");
  const lang = useLocale() as "zh-TW" | "en";
  const { data, error, reload } = useAdmin<Payload>("/api/admin/site-scenes");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<Row | null>(null);
  const rows = data?.scenes ?? [];

  const say = (code: string, detail?: string) => (known(code) ? t(`siteScenes.errors.${code}`, { detail: detail ?? "" }) : t("common.statusCode", { status: code }));
  // what changed reaches this page's own room (and the next visitor) without a reload
  const done = async () => {
    await reload();
    void loadSiteScenes();
  };
  const call = async (url: string, init: RequestInit, ok: string) => {
    try {
      const r = await fetch(url, init);
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; detail?: string; added?: string[]; updated?: string[] };
      if (!r.ok || j.ok === false) {
        setProblem(say(j.error ?? String(r.status), j.detail));
        return null;
      }
      setProblem(null);
      toast.success(ok);
      await done();
      return j;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
      return null;
    }
  };
  const patch = (body: object, ok: string) => call("/api/admin/site-scenes", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, ok);

  const importPack = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setBusy(true);
    const form = new FormData();
    form.set("pack", file, file.name);
    try {
      const r = await fetch("/api/admin/site-scenes", { method: "POST", body: form });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; detail?: string; added?: string[]; updated?: string[] };
      if (!r.ok || j.ok === false) setProblem(say(j.error ?? String(r.status), j.detail));
      else {
        setProblem(null);
        toast.success(t("siteScenes.imported", { added: j.added?.length ?? 0, updated: j.updated?.length ?? 0 }));
        await done();
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const move = (i: number, by: -1 | 1) => {
    const ids = rows.map((r) => r.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void patch({ action: "reorder", ids }, t("siteScenes.reordered"));
  };

  return (
    <Panel title={t("siteScenes.title")} description={t("siteScenes.description")}>
      <div className="flex flex-col gap-3 p-4">
        <FileDropzone accept=".zip,application/zip" disabled={busy} onFiles={(f) => void importPack(f)} className="gap-1.5 py-5">
          <Package className="size-5 text-muted-foreground" aria-hidden />
          <span className="text-sm font-medium">{busy ? t("siteScenes.importing") : t("siteScenes.drop")}</span>
          <span className="text-xs text-muted-foreground text-balance">{t("siteScenes.dropHint", { size: fmtBytes(data?.limits.zipBytes ?? 64 * 1024 * 1024) })}</span>
        </FileDropzone>
        {problem && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs break-words">
            {problem}
          </p>
        )}
        {error && !data && <p className="text-xs text-muted-foreground">{error}</p>}
      </div>
      {data && rows.length === 0 && <p className="border-t border-border px-4 py-6 text-center text-sm text-muted-foreground">{t("siteScenes.empty")}</p>}
      {rows.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map((r, i) => {
            const name = r.names[lang];
            return (
              <li key={r.id} data-site-scene={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <span className="block aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-muted">
                  {r.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.thumb} alt="" className="size-full object-cover [image-rendering:pixelated]" />
                  )}
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium">{name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {r.author} · {fmtBytes(r.size)}
                  </p>
                  <p className="truncate text-xs text-muted-foreground/80">
                    {r.id} · {r.pack}
                  </p>
                </div>
                {!r.enabled && <Badge variant="outline">{t("siteScenes.off")}</Badge>}
                <div className="ml-auto flex items-center gap-1">
                  <Switch
                    size="sm"
                    checked={r.enabled}
                    label={t("siteScenes.show", { name })}
                    onCheckedChange={(v) => void patch({ action: "enable", id: r.id, enabled: v }, v ? t("siteScenes.shown") : t("siteScenes.hidden"))}
                  />
                  <IconButton label={t("siteScenes.up", { name })} icon={<ArrowUp className="size-4" />} disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconButton label={t("siteScenes.down", { name })} icon={<ArrowDown className="size-4" />} disabled={i === rows.length - 1} onClick={() => move(i, 1)} />
                  <IconButton label={t("siteScenes.delete", { name })} icon={<Trash2 className="size-4" />} onClick={() => setAsking(r)} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmModal
        isOpen={!!asking}
        variant="danger"
        title={t("siteScenes.confirmTitle", { name: asking?.names[lang] ?? "" })}
        message={t("siteScenes.confirmBody")}
        confirmText={t("siteScenes.confirmDelete")}
        cancelText={t("siteScenes.cancel")}
        onClose={() => setAsking(null)}
        onConfirm={() => {
          const r = asking;
          setAsking(null);
          if (r) void call(`/api/admin/site-scenes/${encodeURIComponent(r.id)}`, { method: "DELETE" }, t("siteScenes.deleted"));
        }}
      />
    </Panel>
  );
}
