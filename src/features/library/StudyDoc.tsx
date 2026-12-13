"use client";

import { useEffect, useState } from "react";
import { BookMarked, Download, NotebookPen, Printer, Trash2 } from "lucide-react";
import { Button, Dialog, DialogContent, DialogTitle, toast } from "@yuhuanowo/yunui";
import { MarkdownRenderer } from "@yuhuanowo/yunui/content";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import "katex/dist/katex.min.css";
import { deleteItem, exportUrl, getItem, KIND_LABEL, printUrl, type Item } from "./items";
import { Quiz } from "./Quiz";
import { useStudyDoc } from "./doc-store";

/** The viewer: a note or study pack rendered with YunUI's Markdown (formulas, tables), or a quiz to take; export as Markdown or print to PDF. */
export function StudyDocViewer() {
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
    await deleteItem(shown.id);
    toast.success(`刪掉了「${shown.title}」`);
    useStudyDoc.getState().close();
    window.dispatchEvent(new Event("nook:study-changed"));
  };
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && useStudyDoc.getState().close()}>
      <DialogContent closeLabel="關閉" aria-describedby={undefined} className="flex max-h-[min(88vh,900px)] w-[min(760px,calc(100vw-24px))] max-w-none flex-col gap-0 overflow-hidden p-0">
        <div className="flex items-center gap-3 border-b border-border px-5 py-3 pr-12">
          <IconTile size={32}>{shown?.kind === "pack" ? <BookMarked /> : <NotebookPen />}</IconTile>
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base">{shown?.title ?? "載入中…"}</DialogTitle>
            {shown && (
              <p className="truncate text-xs text-muted-foreground">
                {KIND_LABEL[shown.kind]} · {new Date(shown.updatedAt).toLocaleDateString("zh-TW")}
                {shown.sources.length ? ` · 出處：${shown.sources.map((s) => `${s.name ?? ""}${s.page ? ` p.${s.page}` : ""}`).join("、")}` : ""}
              </p>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {!shown ? (
            <div className="h-40 animate-pulse rounded-xl bg-tile" />
          ) : shown.kind === "quiz" ? (
            <Quiz id={shown.id} className="border-0" />
          ) : (
            <MarkdownRenderer content={shown.body} className="prose-sm" />
          )}
        </div>
        {shown && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
            <Button size="sm" variant="secondary" onClick={() => window.open(exportUrl(shown.id), "_blank")}>
              <Download className="size-3.5" />
              匯出 Markdown
            </Button>
            <Button size="sm" variant="secondary" onClick={() => window.open(printUrl(shown.id), "_blank")}>
              <Printer className="size-3.5" />
              列印／存成 PDF
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto text-error" onClick={() => void del()}>
              <Trash2 className="size-3.5" />
              刪除
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
