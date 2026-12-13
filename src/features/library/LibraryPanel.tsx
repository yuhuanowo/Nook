"use client";

import { useMemo, useRef, useState } from "react";
import {
  AudioLines,
  BookOpen,
  Globe,
  ExternalLink,
  FileText,
  FileType,
  FolderInput,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  MoreHorizontal,
  Presentation,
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
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  cn,
  toast,
} from "@yuhuanowo/yunui";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { useRoomUi } from "@/features/room/store";
import { SubjectDot, useSubjects } from "@/features/tasks/subjects";
import { askCompanion } from "@/features/agent/chat";
import { openLogin } from "@/features/account/LoginDialog";
import { useSessionUser } from "@/lib/auth/session-client";
import { Kept } from "./Kept";
import { useStudyDoc } from "./doc-store";
import { plain } from "./plain";

export { plain };
import { cancelJob, fmtSize, moveFile, removeFile, searchLibrary, uploadFile, useLibrary, type Hit, type LibFile, type LibJob } from "./api";

/*
 * 資料夾: a folder per subject for lecture notes, slides, Word files, photos of notes and
 * recordings. Files are read on the server in the background (scans and photos by the vision
 * model, page by page); the companion reads and searches them with its tools.
 */

const KIND = {
  pdf: { icon: FileText, label: "PDF" },
  slides: { icon: Presentation, label: "投影片" },
  doc: { icon: FileType, label: "Word" },
  image: { icon: ImageIcon, label: "圖片" },
  audio: { icon: AudioLines, label: "錄音" },
  text: { icon: FileText, label: "文字" },
} as const;

const ALL = "__all";
const NONE = "__none";

export function LibraryPanel() {
  const signedIn = useSessionUser((s) => !!s.user);
  if (!signedIn)
    return (
      <>
        <PanelHeader title="資料夾" />
        <EmptyState
          icon={<FolderOpen className="size-5" />}
          title="把講義放進科目資料夾"
          description="登入後上傳 PDF、投影片、Word 和筆記照片，讀書夥伴就能照你的講義出題、整理重點。"
          action={
            <Button variant="primary" size="sm" onClick={openLogin}>
              登入
            </Button>
          }
        />
      </>
    );
  return <Folders />;
}

function Folders() {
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
    if (audio.length && !lib?.can.transcribe) toast.error("閘道還沒有語音辨識模型，錄音沒辦法轉成文字");
    const ok = list.filter((f) => !audio.includes(f) || lib?.can.transcribe);
    setUploading((u) => [...u, ...ok.map((f) => ({ name: f.name, size: f.size }))]);
    for (const f of ok) {
      const r = await uploadFile(f, target);
      setUploading((u) => u.filter((x) => x.name !== f.name));
      if (!r.ok) toast.error(`${f.name}：${r.error}`);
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

  return (
    <div className="flex flex-col">
      <PanelHeader
        title="資料夾"
        tabs={{
          options: [
            { value: "files", label: "資料" },
            { value: "notes", label: "筆記" },
            { value: "quizzes", label: "測驗" },
            { value: "mistakes", label: "錯題" },
            { value: "sources", label: "來源" },
          ],
          value: tab,
          onChange: setTab,
        }}
        action={
          <Select value={subject} onValueChange={setSubject}>
            <SelectTrigger className="h-8 w-36" aria-label="科目">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>全部科目</SelectItem>
              <SelectItem value={NONE}>未分類</SelectItem>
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
            label={target ? `放進「${byId.get(target)?.name ?? ""}」` : "拖進講義、投影片、筆記照片"}
            hint={`PDF · PPTX · DOCX · 圖片${lib?.can.transcribe ? " · 錄音" : ""} · 每個 ${lib ? Math.round(lib.limits.file / 1024 / 1024) : 25} MB 內`}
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
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="在資料裡找…（例如：連鎖律）" aria-label="搜尋資料" className="h-9 pr-9 pl-8" />
              {(query || hits) && (
                <IconButton
                  type="button"
                  label="清除搜尋"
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
              <p className="py-6 text-center text-xs text-muted-foreground">讀不到資料夾（{error}）</p>
            ) : !lib ? (
              <div className="flex justify-center py-8">
                <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="載入中" />
              </div>
            ) : hits ? (
              <Results hits={hits} searching={searching} />
            ) : files.length === 0 && uploading.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">{subject === ALL ? "還沒有資料。上傳之後，讀書夥伴就能照你的講義回答和出題。" : "這個科目還沒有資料。"}</p>
            ) : (
              <ul className="flex flex-col gap-1" aria-label="檔案">
                {uploading.map((u) => (
                  <li key={`up-${u.name}`} className="flex items-center gap-3 rounded-xl px-2 py-2">
                    <IconTile size={36}>
                      <Upload />
                    </IconTile>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{u.name}</p>
                      <p className="text-xs text-muted-foreground">上傳中 · {fmtSize(u.size)}</p>
                    </div>
                    <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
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
              <div className="flex items-center justify-between gap-3">
                <span>
                  {fmtSize(lib.used)} / {fmtSize(lib.limits.total)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Badge variant="outline" className="text-[10.5px]">
                    {lib.can.semantic ? "語意搜尋" : "關鍵字搜尋"}
                  </Badge>
                  <Badge variant="outline" className="text-[10.5px]" title={lib.can.ocr === "model" ? `掃描檔和照片由 ${lib.can.ocrModel ?? "模型"} 辨識` : "掃描檔和照片在伺服器上用 Tesseract 辨識"}>
                    {lib.can.ocr === "model" ? "模型辨識" : "本機辨識"}
                  </Badge>
                </span>
              </div>
              <Progress value={Math.max(1, usedPct)} className="h-1 bg-foreground/10" aria-label="資料夾用量" />
              {!lib.can.transcribe && <p>錄音：閘道還沒有語音辨識模型，暫時不能上傳。</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Results({ hits, searching }: { hits: { q: string; hits: Hit[]; mode: string }; searching: boolean }) {
  if (searching)
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="搜尋中" />
      </div>
    );
  if (!hits.hits.length) return <p className="py-6 text-center text-xs text-muted-foreground">資料裡找不到「{hits.q}」。</p>;
  return (
    <ul className="flex flex-col gap-1" aria-label="搜尋結果">
      {hits.hits.map((h, i) => (
        <li key={i} className="rounded-xl px-2 py-2 hover:bg-muted/50">
          <a
            href={h.url ?? (h.fileId ? `/api/study/files/${h.fileId}/raw` : "#")}
            target={h.itemId ? undefined : "_blank"}
            rel="noreferrer"
            onClick={(e) => {
              // a note or pack opens in the viewer
              if (h.itemId) {
                e.preventDefault();
                useStudyDoc.getState().open(h.itemId);
              }
            }}
            className="block outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {h.url ? <Globe className="size-3.5" aria-hidden /> : <BookOpen className="size-3.5" aria-hidden />}
              <span className="truncate">{h.name}</span>
              {h.fileId && <span className="shrink-0">· 第 {h.page} 頁</span>}
              {h.url && <span className="shrink-0">· {new URL(h.url).hostname.replace(/^www\./, "")}</span>}
            </p>
            <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed">{plain(h.text)}</p>
          </a>
        </li>
      ))}
      <li className="px-2 pt-1 text-[11px] text-muted-foreground">{hits.mode === "semantic" ? "按意思找（embedding）＋關鍵字" : "按關鍵字找"}</li>
    </ul>
  );
}

function FileRow({ f, job, subjectName, showSubject, onChange }: { f: LibFile; job?: LibJob; subjectName?: string; showSubject: boolean; onChange: () => void }) {
  const { active } = useSubjects();
  const K = KIND[f.kind] ?? KIND.text;
  const [open, setOpen] = useState(false);
  const ocr = f.pageInfo.filter((p) => p.method === "ocr");
  const conf = ocr.length ? Math.round((ocr.reduce((n, p) => n + (p.confidence ?? 0), 0) / ocr.length) * 100) : null;
  const running = f.status === "processing";
  const current = job?.steps.find((s) => s.state === "running") ?? job?.steps.find((s) => s.state === "pending");
  const meta = running
    ? (current?.label ?? "準備中") + (job && job.steps.length > 1 ? ` · ${job.steps.filter((s) => s.state === "done").length}/${job.steps.length}` : "")
    : f.status === "failed"
      ? (f.error ?? "讀不出來")
      : [
          showSubject && (subjectName ?? "未分類"),
          K.label,
          f.kind === "image" ? null : `${f.pages} ${f.kind === "slides" ? "張" : "頁"}`,
          conf != null ? `${ocr.every((p) => p.engine === "local") ? "本機辨識" : ocr.some((p) => p.engine === "local") ? "部分本機辨識" : "模型辨識"} · 把握 ${conf}%` : null,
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
    toast.success(`刪掉了「${f.name}」`);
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
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label="讀取中" />
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={`${f.name} 的動作`} icon={<MoreHorizontal className="size-4" />} className="shrink-0 p-1.5 opacity-70 group-hover:opacity-100" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {f.status === "ready" && (
                <>
                  <DropdownMenuItem onSelect={() => ask(`幫我整理「${f.name}」的重點`)}>
                    <Sparkles />
                    請夥伴整理重點
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => ask(`用「${f.name}」出 5 題考我`)}>
                    <BookOpen />
                    請夥伴出題
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem asChild>
                <a href={`/api/study/files/${f.id}/raw`} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  開啟原檔
                </a>
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <FolderInput />
                  移到…
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuLabel className="text-xs">科目</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => void moveFile(f.id, null).then(onChange)}>未分類</DropdownMenuItem>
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
                刪除
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {running && job && (
        <div className="px-2 pb-2 pl-[3.75rem]">
          <Progress value={Math.max(4, Math.round(job.progress * 100))} className="h-1 bg-foreground/10" aria-label={`${f.name} 讀取進度`} />
        </div>
      )}
      {running && job && job.steps.length > 1 && <JobSteps job={job} />}
      {open && !running && f.pageInfo.length > 0 && <PageList f={f} />}
      {running && job && (
        <div className="flex justify-end px-2 pb-2">
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => void cancelJob(job.id).then(onChange)}>
            停止
          </Button>
        </div>
      )}
    </li>
  );
}

/** What reading the file did, step by step (OCR pages with how sure the model was). */
function JobSteps({ job }: { job: LibJob }) {
  const ref = useRef<HTMLOListElement>(null);
  return (
    <ol ref={ref} className="mx-2 mb-2 ml-[3.75rem] flex max-h-40 flex-col gap-1 overflow-y-auto text-xs" aria-label="讀取步驟">
      {job.steps.map((s, i) => (
        <li key={i} className="flex items-center gap-2">
          <span
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              s.state === "done" ? "bg-success" : s.state === "running" ? "animate-pulse bg-primary" : s.state === "failed" ? "bg-error" : "bg-muted-foreground/30",
            )}
            aria-hidden
          />
          <span className={cn(s.state === "pending" && "text-muted-foreground")}>{s.label}</span>
          {s.detail && <span className="truncate text-muted-foreground">· {s.detail}</span>}
        </li>
      ))}
    </ol>
  );
}

function PageList({ f }: { f: LibFile }) {
  return (
    <ol className="mx-2 mb-2 ml-[3.75rem] flex flex-col gap-1 text-xs text-muted-foreground">
      {f.pageInfo.slice(0, 30).map((p) => (
        <li key={p.page}>
          第 {p.page} 頁 ·{" "}
          {p.method === "ocr"
            ? `${p.engine === "local" ? "本機辨識" : "模型辨識"}${p.chars ? `（把握 ${Math.round((p.confidence ?? 0) * 100)}%）` : "失敗"}`
            : p.method === "transcript"
              ? "逐字稿"
              : "文字"}{" "}
          · {p.chars} 字
        </li>
      ))}
    </ol>
  );
}
