"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";
import {
  AudioLines,
  BookOpen,
  ExternalLink,
  FileText,
  FileType,
  FolderInput,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Loader2,
  MoreHorizontal,
  NotebookPen,
  Presentation,
  ScanText,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  EmptyState,
  FileDropzone,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  cn,
  toast,
} from "@yuhuanowo/yunui";
import { AgentJobCard, type AgentTimelineTaskBlock } from "@yuhuanowo/yunui/ai";
import { ContextCards, ChatAttachment } from "@yuhuanowo/yunui/chat";
import { IconTile, MetricBar, PageEmptyState, PageErrorState, PageLoadingState } from "@yuhuanowo/yunui/patterns";
import { timelineLabels, type StepT } from "@/features/agent/steps";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { useRoomUi } from "@/features/room/store";
import { SubjectDot, useSubjects } from "@/features/tasks/subjects";
import { askCompanion } from "@/features/agent/chat";
import { openLogin } from "@/features/account/LoginDialog";
import { useSessionUser } from "@/lib/auth/session-client";
import { Kept } from "./Kept";
import { useStudyDoc } from "./doc-store";
import { plain } from "./plain";
import type { LibT } from "./items";

export { plain };
import { cancelJob, fmtSize, moveFile, removeFile, searchLibrary, uploadFile, useLibrary, type Hit, type LibFile, type LibJob } from "./api";

/*
 * 資料夾: a folder per subject for lecture notes, slides, Word files, photos of notes and
 * recordings. Files are read on the server in the background (scans and photos by the vision
 * model, page by page); the companion reads and searches them with its tools.
 */

/** the icon of each kind of file; the names come from the `library` catalogue (fileKind.<kind>) */
const KIND = {
  pdf: { icon: FileText },
  slides: { icon: Presentation },
  doc: { icon: FileType },
  image: { icon: ImageIcon },
  audio: { icon: AudioLines },
  text: { icon: FileText },
} as const;

const ALL = "__all";
const NONE = "__none";

export function LibraryPanel() {
  const t = useTranslations("library");
  const signedIn = useSessionUser((s) => !!s.user);
  if (!signedIn)
    return (
      <>
        <PanelHeader title={t("title")} />
        <EmptyState
          icon={<FolderOpen className="size-5" />}
          title={t("signedOut.title")}
          description={t("signedOut.desc")}
          action={
            <Button variant="primary" size="sm" onClick={openLogin}>
              {t("signedOut.signIn")}
            </Button>
          }
        />
      </>
    );
  return <Folders />;
}

function Folders() {
  const t = useTranslations("library");
  const ts = useTranslations("study") as unknown as (key: string, values?: Record<string, string | number>) => string;
  const tl = t as unknown as LibT;
  const [tab, setTab] = useState<"files" | "notes" | "quizzes" | "mistakes" | "sources">("files");
  const { lib, jobs, error, refresh } = useLibrary(true);
  const { active, byId } = useSubjects();
  const [subject, setSubject] = useState<string>(ALL);
  const [uploading, setUploading] = useState<{ name: string; size: number }[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ q: string; hits: Hit[]; mode: string } | null>(null);
  const [searching, setSearching] = useState(false);

  const files = useMemo(() => (lib?.files ?? []).filter((f) => subject === ALL || (subject === NONE ? !f.subjectId : f.subjectId === subject)), [lib, subject]);
  const target = subject === ALL || subject === NONE ? null : subject;

  const accept = [".pdf", ".pptx", ".docx", ".txt", ".md", "image/*", ...(lib?.can.transcribe ? ["audio/*", ".m4a", ".mp3", ".wav"] : [])].join(",");

  const onFiles = async (list: File[]) => {
    const audio = list.filter((f) => f.type.startsWith("audio/") || /\.(m4a|mp3|wav|aac|ogg)$/i.test(f.name));
    if (audio.length && !lib?.can.transcribe) toast.error(t("files.noSpeech"));
    const ok = list.filter((f) => !audio.includes(f) || lib?.can.transcribe);
    setUploading((u) => [...u, ...ok.map((f) => ({ name: f.name, size: f.size }))]);
    for (const f of ok) {
      const r = await uploadFile(f, target);
      setUploading((u) => u.filter((x) => x.name !== f.name));
      if (!r.ok) toast.error(t("files.fileError", { name: f.name, error: r.error }));
      await refresh();
    }
  };

  const search = async () => {
    const q = query.trim();
    if (!q) return setHits(null);
    setSearching(true);
    const r = await searchLibrary(q, subject === ALL ? undefined : subject === NONE ? null : subject);
    setSearching(false);
    setHits({ q, ...r });
  };

  const usedPct = lib ? Math.min(100, (lib.used / lib.limits.total) * 100) : 0;
  // a little used must still show a sliver of bar
  const shownPct = lib && lib.used > 0 ? Math.max(usedPct, 2) : usedPct;
  const ocrName = lib?.can.ocrModel ?? t("footer.modelFallback");

  return (
    // a floor on the height keeps the bottom-anchored header where it is as the tabs change
    <div className="flex min-h-[min(30rem,62dvh)] flex-col">
      <PanelHeader
        title={t("title")}
        tabs={{
          options: [
            { value: "files", label: t("tabs.files") },
            { value: "notes", label: t("tabs.notes") },
            { value: "quizzes", label: t("tabs.quizzes") },
            { value: "mistakes", label: t("tabs.mistakes") },
            { value: "sources", label: t("tabs.sources") },
          ],
          value: tab,
          onChange: setTab,
        }}
        action={
          <Select value={subject} onValueChange={setSubject}>
            <SelectTrigger className="h-8 w-36" aria-label={t("subject.label")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("subject.all")}</SelectItem>
              <SelectItem value={NONE}>{t("subject.none")}</SelectItem>
              {active.length > 0 && <SelectSeparator />}
              {active.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  <span className="flex items-center gap-2">
                    <SubjectDot color={s.color} />
                    {s.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      {tab !== "files" ? (
        <Kept tab={tab} subject={subject === ALL ? undefined : subject === NONE ? null : subject} />
      ) : (
        <>
          <FileDropzone
            multiple
            accept={accept}
            onFiles={(f) => void onFiles(f)}
            icon={<Upload className="size-5" />}
            label={target ? t("drop.toFolder", { name: byId.get(target)?.name ?? "" }) : t("drop.any")}
            hint={t("drop.hint", { audio: lib?.can.transcribe ? t("drop.audio") : "", mb: lib ? Math.round(lib.limits.file / 1024 / 1024) : 25 })}
            className="py-5"
          />

          {lib && (lib.files.length > 0 || hits) && (
            <form
              className="relative mt-3"
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.label")} className="h-9 pr-9 pl-8" />
              {(query || hits) && (
                <IconButton
                  type="button"
                  label={t("search.clear")}
                  icon={<X className="size-4" />}
                  className="absolute top-1/2 right-1 -translate-y-1/2 p-1.5"
                  onClick={() => {
                    setQuery("");
                    setHits(null);
                  }}
                />
              )}
            </form>
          )}

          <div className="-mx-1 mt-3 max-h-[min(44vh,380px)] overflow-y-auto px-1">
            {error && !lib ? (
              <PageErrorState compact message={t("error", { error })} />
            ) : !lib ? (
              <PageLoadingState compact message={t("loading")} />
            ) : hits ? (
              <Results hits={hits} searching={searching} files={files} />
            ) : files.length === 0 && uploading.length === 0 ? (
              <PageEmptyState compact icon={FolderOpen} title={subject === ALL ? t("empty.allTitle") : t("empty.subjectTitle")} description={subject === ALL ? t("empty.desc") : undefined} />
            ) : (
              <ul className="flex flex-col gap-1" aria-label={t("files.label")}>
                {uploading.map((u) => (
                  <li key={`up-${u.name}`} className="px-2 py-1">
                    <ChatAttachment name={u.name} meta={t("files.uploading", { size: fmtSize(u.size) })} status="loading" icon={<Upload className="size-4" aria-hidden />} className="bg-transparent" />
                  </li>
                ))}
                {files.map((f) => (
                  <FileRow
                    key={f.id}
                    f={f}
                    job={f.jobId ? jobs[f.jobId] : undefined}
                    subjectName={f.subjectId ? byId.get(f.subjectId)?.name : undefined}
                    showSubject={subject === ALL}
                    onChange={refresh}
                  />
                ))}
              </ul>
            )}
          </div>

          {lib && (
            <div className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5" title={lib.can.semantic ? ts("statusSemanticTitle") : ts("statusKeywordTitle")}>
                  {lib.can.semantic ? <Sparkles className="size-3.5" aria-hidden /> : <Search className="size-3.5" aria-hidden />}
                  {lib.can.semantic ? ts("statusSemantic") : ts("statusKeyword")}
                </span>
                <span
                  className="inline-flex items-center gap-1.5"
                  title={lib.can.ocr === "model" ? ts("statusOcrModelTitle", { model: ocrName }) : ts("statusOcrLocalTitle")}
                >
                  <ScanText className="size-3.5" aria-hidden />
                  {lib.can.ocr === "model" ? ts("statusOcrModel", { model: ocrName }) : ts("statusOcrLocal")}
                </span>
              </div>
              <MetricBar icon={false} label={t("footer.usage")} value={<span className="text-xs tabular-nums">{`${fmtSize(lib.used)} / ${fmtSize(lib.limits.total)}`}</span>} percentage={shownPct} />
              {!lib.can.transcribe && <p>{ts("noAudioNow")}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Results({ hits, searching, files }: { hits: { q: string; hits: Hit[]; mode: string }; searching: boolean; files: LibFile[] }) {
  const t = useTranslations("library");
  if (searching) return <PageLoadingState compact message={t("search.searching")} />;
  if (!hits.hits.length) return <PageEmptyState compact icon={Search} title={t("search.none", { q: hits.q })} />;
  return (
    <div role="region" aria-label={t("search.region")} className="flex flex-col gap-1.5">
      <ContextCards
        density="compact"
        showHeader={false}
        className="max-w-none"
        labels={{ openSource: (source) => t("search.openSource", { source }) }}
        onSourceOpen={(c) => {
          // a note or pack opens in the viewer
          const h = hits.hits[Number(c.id)];
          if (h?.itemId) useStudyDoc.getState().open(h.itemId);
        }}
        chunks={hits.hits.map((h, i) => {
          // the mark says what it came from: the file's own type, a globe for a web page, a note for a note
          const Icon = h.url ? Globe : h.fileId ? (KIND[files.find((f) => f.id === h.fileId)?.kind ?? "text"] ?? KIND.text).icon : NotebookPen;
          return {
            id: String(i),
            title: h.name,
            icon: <Icon />,
            body: plain(h.text),
            source: h.url ? new URL(h.url).hostname.replace(/^www\./, "") : h.fileId ? t("search.page", { page: h.page }) : t("kind.note"),
            domain: h.url ? new URL(h.url).hostname : undefined,
            href: h.itemId ? undefined : (h.url ?? (h.fileId ? `/api/study/files/${h.fileId}/raw` : undefined)),
          };
        })}
      />
      <p className="px-2 text-[11px] text-muted-foreground">{hits.mode === "semantic" ? t("search.byMeaning") : t("search.byKeyword")}</p>
    </div>
  );
}

function FileRow({ f, job, subjectName, showSubject, onChange }: { f: LibFile; job?: LibJob; subjectName?: string; showSubject: boolean; onChange: () => void }) {
  const t = useTranslations("library");
  const tc = useTranslations("companion") as unknown as StepT;
  const { active } = useSubjects();
  const K = KIND[f.kind] ?? KIND.text;
  const kindLabel = t(`fileKind.${f.kind in KIND ? f.kind : "text"}` as "fileKind.text");
  const [open, setOpen] = useState(false);
  const ocr = f.pageInfo.filter((p) => p.method === "ocr");
  const conf = ocr.length ? Math.round((ocr.reduce((n, p) => n + (p.confidence ?? 0), 0) / ocr.length) * 100) : null;
  const running = f.status === "processing";
  const current = job?.steps.find((s) => s.state === "running") ?? job?.steps.find((s) => s.state === "pending");
  const meta = running
    ? (current?.label ?? t("files.preparing")) + (job && job.steps.length > 1 ? ` · ${job.steps.filter((s) => s.state === "done").length}/${job.steps.length}` : "")
    : f.status === "failed"
      ? (f.error ?? t("files.unreadable"))
      : [
          showSubject && (subjectName ?? t("subject.none")),
          kindLabel,
          f.kind === "image" ? null : f.kind === "slides" ? t("files.slides", { count: f.pages }) : t("files.pages", { count: f.pages }),
          conf != null
            ? `${ocr.every((p) => p.engine === "local") ? t("files.ocrLocal") : ocr.some((p) => p.engine === "local") ? t("files.ocrPartLocal") : t("files.ocrModel")} · ${t("files.sure", { conf })}`
            : null,
          f.error,
        ]
          .filter(Boolean)
          .join(" · ");

  const ask = (text: string) => {
    useRoomUi.getState().openPanel("companion");
    void askCompanion(text);
  };
  const del = async () => {
    await removeFile(f.id);
    toast.success(t("files.deleted", { name: f.name }));
    onChange();
  };

  return (
    <li className="group rounded-xl hover:bg-muted/40">
      <div className="flex items-center gap-3 px-2 py-2">
        <IconTile size={36} className={cn(f.status === "failed" && "text-warning")}>
          <K.icon />
        </IconTile>
        <Button
          variant="ghost"
          className="h-auto min-w-0 flex-1 flex-col items-start gap-0 rounded-md bg-transparent px-0 py-0 text-left font-normal text-foreground hover:bg-transparent hover:text-foreground focus-visible:bg-transparent active:bg-transparent"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          <span className="block w-full truncate text-sm font-medium text-foreground">{f.name}</span>
          <span className={cn("block w-full truncate text-xs text-muted-foreground", f.status === "failed" && "text-warning")}>{meta}</span>
        </Button>
        {running ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label={t("files.readingLabel")} />
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={t("files.actions", { name: f.name })} icon={<MoreHorizontal className="size-4" />} className="shrink-0 p-1.5 opacity-70 group-hover:opacity-100" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {f.status === "ready" && (
                <>
                  <DropdownMenuItem onSelect={() => ask(t("files.askSummary", { name: f.name }))}>
                    <Sparkles />
                    {t("files.menu.summarize")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => ask(t("files.askQuiz", { name: f.name }))}>
                    <BookOpen />
                    {t("files.menu.quiz")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem asChild>
                <a href={`/api/study/files/${f.id}/raw`} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  {t("files.menu.open")}
                </a>
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <FolderInput />
                  {t("files.menu.move")}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuLabel className="text-xs">{t("files.menu.subject")}</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => void moveFile(f.id, null).then(onChange)}>{t("subject.none")}</DropdownMenuItem>
                  {active.map((s) => (
                    <DropdownMenuItem key={s.id} onSelect={() => void moveFile(f.id, s.id).then(onChange)}>
                      <SubjectDot color={s.color} />
                      {s.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void del()} className="text-error focus:text-error">
                <Trash2 />
                {t("files.menu.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {running && job && (
        <AgentJobCard
          compact
          className="mx-2 mb-2 ml-[3.75rem]"
          title={f.name}
          status="running"
          done={job.steps.filter((x) => x.state === "done").length}
          total={job.steps.length}
          statusText={t("files.reading", { pct: Math.round(job.progress * 100) })}
          onCancel={() => void cancelJob(job.id).then(onChange)}
          steps={job.steps.length > 1 ? jobBlocks(job) : []}
          labels={{ ...timelineLabels(tc), cancel: t("files.cancel"), progress: t("files.progress", { name: f.name }), summary: () => t("files.steps") }}
        />
      )}
      {open && !running && f.pageInfo.length > 0 && <PageList f={f} />}
    </li>
  );
}

/** What reading the file did, step by step (OCR pages with how sure the model was), as timeline task rows. */
function jobBlocks(job: LibJob): AgentTimelineTaskBlock[] {
  return job.steps.map((s, i) => ({
    kind: "task" as const,
    id: `${job.id}-${i}`,
    label: s.label,
    status: s.state === "pending" ? ("pending" as const) : s.state === "running" ? ("running" as const) : s.state === "failed" ? ("failed" as const) : ("done" as const),
    ...(s.detail ? { details: [{ id: `${job.id}-${i}-d`, label: s.detail }] } : {}),
  }));
}

function PageList({ f }: { f: LibFile }) {
  const t = useTranslations("library");
  return (
    <ol className="mx-2 mb-2 ml-[3.75rem] flex flex-col gap-1 text-xs text-muted-foreground">
      {f.pageInfo.slice(0, 30).map((p) => {
        const engine = p.engine === "local" ? t("files.ocrLocal") : t("files.ocrModel");
        const how =
          p.method === "ocr"
            ? p.chars
              ? t("files.howOcr", { engine, conf: Math.round((p.confidence ?? 0) * 100) })
              : t("files.howFailed")
            : p.method === "transcript"
              ? t("files.howTranscript")
              : t("files.howText");
        return <li key={p.page}>{t("files.pageLine", { page: p.page, how, chars: p.chars })}</li>;
      })}
    </ol>
  );
}
