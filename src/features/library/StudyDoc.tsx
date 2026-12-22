"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Download, Printer, Trash2 } from "lucide-react";
import { Button, Dialog, DialogContent, DialogTitle, toast } from "@yuhuanowo/yunui";
import { ArtifactKindTile } from "@yuhuanowo/yunui/ai";
import { InlineCitation, MarkdownRenderer } from "@yuhuanowo/yunui/content";
import { PageLoadingState } from "@yuhuanowo/yunui/patterns";
import "katex/dist/katex.min.css";
import { deleteItem, exportUrl, getItem, kindName, printUrl, type Item, type LibT } from "./items";
import { Quiz } from "./Quiz";
import { useStudyDoc } from "./doc-store";

/** The viewer: a note or study pack rendered with YunUI's Markdown (formulas, tables), or a quiz to take; export as Markdown or print to PDF. */
export function StudyDocViewer() {
  const t = useTranslations("library");
  const tl = t as unknown as LibT;
  const format = useFormatter();
  const id = useStudyDoc((s) => s.id);
  const [item, setItem] = useState<Item | null>(null);
  useEffect(() => {
    let alive = true;
    if (id) void getItem(id).then((r) => alive && setItem(r?.item ?? null));
    return () => {
      alive = false;
    };
  }, [id]);
  const shown = item && item.id === id ? item : null;
  const del = async () => {
    if (!shown) return;
    if (!(await deleteItem(shown.id))) return void toast.error(t("viewer.deleteFailed"));
    toast.success(t("viewer.deleted", { title: shown.title }));
    useStudyDoc.getState().close();
    window.dispatchEvent(new Event("nook:study-changed"));
  };
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && useStudyDoc.getState().close()}>
      <DialogContent closeLabel={t("viewer.close")} aria-describedby={undefined} className="flex max-h-[min(88vh,900px)] w-[min(760px,calc(100vw-24px))] max-w-none flex-col gap-0 overflow-hidden p-0">
        <div className="flex items-center gap-3 border-b border-border px-5 py-3 pr-12">
          <ArtifactKindTile kind={shown?.kind ?? "note"} size={32} />
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base">{shown?.title ?? t("viewer.loading")}</DialogTitle>
            {shown && (
              <p className="truncate text-xs text-muted-foreground">
                {kindName(shown.kind, tl)} · {format.dateTime(new Date(shown.updatedAt), { year: "numeric", month: "numeric", day: "numeric" })}
              </p>
            )}
          </div>
        </div>
        {shown && shown.sources.length > 0 && (
          // where it came from: one chip per file and page, hovering shows which
          <div className="flex flex-wrap items-center gap-y-1 border-b border-border px-4 py-2" aria-label={t("viewer.sources")} role="group">
            <span className="px-1 text-xs text-muted-foreground">{t("viewer.sources")}</span>
            {shown.sources.map((src, i) => (
              <InlineCitation
                key={i}
                label={`${src.name ?? t("viewer.material")}${src.page ? t("viewer.pageShort", { page: src.page }) : ""}`}
                title={src.name ?? t("viewer.material")}
                meta={src.page ? t("viewer.pageMeta", { page: src.page }) : undefined}
                onOpen={src.fileId ? () => window.open(`/api/study/files/${src.fileId}/raw${src.page ? `#page=${src.page}` : ""}`, "_blank") : undefined}
              />
            ))}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {!shown ? (
            <PageLoadingState compact />
          ) : shown.kind === "quiz" ? (
            <Quiz id={shown.id} className="border-0" />
          ) : (
            <MarkdownRenderer blockRemoteImages content={shown.body} className="prose-sm" />
          )}
        </div>
        {shown && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
            <Button size="sm" variant="secondary" onClick={() => window.open(exportUrl(shown.id), "_blank")}>
              <Download className="size-3.5" />
              {t("viewer.exportMd")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => window.open(printUrl(shown.id), "_blank")}>
              <Printer className="size-3.5" />
              {t("viewer.print")}
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto text-error" onClick={() => void del()}>
              <Trash2 className="size-3.5" />
              {t("viewer.delete")}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
