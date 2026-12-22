"use client";

import { useState } from "react";
import { Download, FileDown } from "lucide-react";
import { Button, toast } from "@yuhuanowo/yunui";
import { IconTile, SettingRow } from "@yuhuanowo/yunui/patterns";
import { useTranslations } from "next-intl";

/** Signed in: the server makes a zip and the browser saves it as it arrives. Signed out: this device's data as JSON. */
export function ExportData({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("account");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      if (!signedIn) {
        const { localExport } = await import("@/lib/db/export-local");
        const { filename, blob } = await localExport();
        const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: filename });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        return toast.success(t("pane.exportStarted"));
      }
      const r = await fetch("/api/account/export", { method: "POST" });
      const j = (await r.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!r.ok || !j?.url) return toast.error(t("pane.exportFailed"), j?.error ?? "");
      // a plain navigation: the browser writes the archive to disk while the server is still making it
      const a = Object.assign(document.createElement("a"), { href: j.url, download: "" });
      a.click();
      toast.success(t("pane.exportStarted"));
    } catch (e) {
      toast.error(t("pane.exportFailed"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingRow
      stack={false}
      title={
        <span className="flex items-center gap-2">
          <IconTile size={24}>
            <FileDown />
          </IconTile>
          {t("pane.exportTitle")}
        </span>
      }
      description={signedIn ? t("pane.exportDesc") : t("pane.exportDescLocal")}
      control={
        <Button size="sm" variant="secondary" loading={busy} onClick={() => void run()}>
          <Download className="size-3.5" />
          {t("pane.exportButton")}
        </Button>
      }
    />
  );
}
