"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, FolderOpen, Trash2, Upload } from "lucide-react";
import { Button, IconButton, Popover, PopoverContent, PopoverTrigger, toast } from "@yuhuanowo/yunui";
import { WorkspaceFileCard } from "./Turn";

interface Listing {
  files: { path: string; size: number; updatedAt: number }[];
  used: number;
  limit: number;
}

const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);

/**
 * The companion's workspace, from the panel's header: what is in it (attachments, what it wrote), to open, download
 * or delete, and a way to put a file in for it to work on.
 */
export function WorkspaceFiles({ disabled }: { disabled?: boolean }) {
  const t = useTranslations("companion.workspace");
  const [list, setList] = useState<Listing | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () =>
    void fetch("/api/agent/workspace")
      .then((r) => (r.ok ? (r.json() as Promise<Listing>) : null))
      .then(setList)
      .catch(() => setList(null));
  const remove = async (path: string) => {
    const r = await fetch(`/api/agent/workspace/file?path=${encodeURIComponent(path)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return void toast.error(t("deleteFailed"));
    load();
  };
  const upload = () => {
    const el = Object.assign(document.createElement("input"), { type: "file", multiple: true });
    el.onchange = async () => {
      setBusy(true);
      for (const f of [...(el.files ?? [])]) {
        const form = new FormData();
        form.append("file", f);
        const r = await fetch("/api/agent/workspace", { method: "POST", body: form }).catch(() => null);
        if (!r?.ok) toast.error(t("uploadFailed", { name: f.name }), r?.status === 413 ? t("tooBig") : undefined);
      }
      setBusy(false);
      load();
    };
    el.click();
  };
  return (
    <Popover onOpenChange={(o) => o && load()}>
      <PopoverTrigger asChild>
        <IconButton label={t("open")} icon={<FolderOpen className="size-4" />} className="p-1.5" disabled={disabled} />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-2rem))] p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-sm font-medium">{t("title")}</p>
          <Button size="sm" variant="ghost" onClick={upload} disabled={busy}>
            <Upload className="size-4" />
            {t("upload")}
          </Button>
        </div>
        <p className="mb-2 text-xs text-muted-foreground">{t("about")}</p>
        {list && list.files.length === 0 && <p className="py-3 text-center text-sm text-muted-foreground">{t("empty")}</p>}
        <ul className="flex max-h-80 flex-col gap-1.5 overflow-y-auto" aria-label={t("title")}>
          {list?.files.map((f) => (
            <li key={f.path} className="flex items-center gap-1">
              <WorkspaceFileCard path={f.path} className="min-w-0 flex-1" />
              <IconButton label={t("delete", { name: f.path })} icon={<Trash2 className="size-4" />} className="p-1.5" onClick={() => void remove(f.path)} />
            </li>
          ))}
        </ul>
        {list && (
          <p className="mt-2 text-right text-[11px] text-muted-foreground tabular-nums">
            <Download className="mr-1 inline size-3" aria-hidden />
            {t("used", { used: mb(list.used), limit: mb(list.limit) })}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
