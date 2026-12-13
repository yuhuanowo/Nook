"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, Download, Globe, Loader2, NotebookPen, Printer, Repeat2, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, IconButton, toast } from "@yuhuanowo/yunui";
import { ArtifactCard, MistakeCard } from "@yuhuanowo/yunui/ai";
import { ContextCards } from "@yuhuanowo/yunui/chat";
import { PageEmptyState, PageLoadingState } from "@yuhuanowo/yunui/patterns";
import { useRoomUi } from "@/features/room/store";
import { askCompanion } from "@/features/agent/chat";
import { useSubjects } from "@/features/tasks/subjects";
import { InlineMath } from "./InlineMath";
import { useStudyDoc } from "./doc-store";
import {
  clearMistake,
  deleteKeptSource,
  exportUrl,
  kindLine,
  listItems,
  listKeptSources,
  listMistakes,
  printUrl,
  quizFromMistakes,
  showAnswer,
  type ItemSummary,
  type KeptSource,
  type Mistake,
} from "./items";

/*
 * 資料夾's other tabs: what the student keeps from studying with the companion.
 *   筆記  notes and study packs (open, export Markdown, print / PDF)
 *   測驗  quizzes with the best score; open to take again
 *   錯題  the mistake log: what was answered, the answer; a review quiz from it, or 已經會了
 */

type Tab = "notes" | "quizzes" | "mistakes" | "sources";

const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 86_400_000);
  return d <= 0 ? "今天" : d === 1 ? "昨天" : `${d} 天前`;
};

const ask = (text: string) => {
  useRoomUi.getState().openPanel("companion");
  void askCompanion(text);
};

export function Kept({ tab, subject }: { tab: Tab; subject?: string | null }) {
  const [items, setItems] = useState<ItemSummary[] | null>(null);
  const [mistakes, setMistakes] = useState<Mistake[] | null>(null);
  const [sources, setSources] = useState<KeptSource[] | null>(null);
  const [making, setMaking] = useState(false);
  const { byId } = useSubjects();

  const load = useCallback(async () => {
    if (tab === "mistakes") setMistakes((await listMistakes())?.mistakes ?? []);
    else if (tab === "sources") setSources((await listKeptSources())?.sources ?? []);
    else setItems((await listItems(tab === "notes" ? "note,pack" : "quiz"))?.items ?? []);
  }, [tab]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- (re)load when the tab changes
    void load();
    const again = () => void load();
    window.addEventListener("nook:study-changed", again);
    window.addEventListener("nook:companion-turn", again);
    return () => {
      window.removeEventListener("nook:study-changed", again);
      window.removeEventListener("nook:companion-turn", again);
    };
  }, [load]);

  const inSubject = <T extends { subjectId: string | null }>(xs: T[]) => (subject === undefined ? xs : xs.filter((x) => x.subjectId === subject));
  const subjectName = (id: string | null) => (id ? byId.get(id)?.name : undefined);

  if (tab === "sources") {
    const list = sources ? inSubject(sources) : null;
    return (
      <List loading={!list} empty={list?.length === 0 ? "還沒有存下的網頁。請夥伴查資料時，它會把值得留的頁面存在這裡，附上為什麼留。" : null} icon={Globe} bare>
        <ContextCards
          density="compact"
          showHeader={false}
          className="max-h-[min(52vh,440px)] max-w-none overflow-y-auto"
          aria-label="存下的網頁"
          role="region"
          labels={{ openSource: (source) => `打開 ${source}` }}
          chunks={(list ?? []).map((src) => ({
            id: src.id,
            title: src.title,
            body: (
              <>
                <span className="block text-xs">{[subjectName(src.subjectId), ago(src.createdAt)].filter(Boolean).join(" · ")}</span>
                {src.note && <span className="mt-0.5 block text-foreground/80">{src.note}</span>}
              </>
            ),
            source: src.domain || src.url,
            domain: src.domain || undefined,
            icon: <Globe />,
            href: src.url,
            actions: (
              <IconButton
                label={`刪掉「${src.title}」`}
                icon={<Trash2 className="size-4" />}
                className="p-1.5"
                onClick={() => void deleteKeptSource(src.id).then(() => setSources((xs) => xs?.filter((x) => x.id !== src.id) ?? null))}
              />
            ),
          }))}
        />
      </List>
    );
  }

  if (tab === "mistakes") {
    const list = mistakes ? inSubject(mistakes) : null;
    const review = async () => {
      setMaking(true);
      const r = await quizFromMistakes(subject);
      setMaking(false);
      if (!r) return toast.error("錯題本是空的");
      useStudyDoc.getState().open(r.quiz.id);
      window.dispatchEvent(new Event("nook:study-changed"));
    };
    return (
      <div className="flex flex-col">
        {list && list.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void review()} disabled={making}>
              {making ? <Loader2 className="size-3.5 animate-spin" /> : <Repeat2 className="size-3.5" />}
              用錯題出一份測驗
            </Button>
            <Button size="sm" variant="ghost" onClick={() => ask("看我的錯題本，幫我把常錯的觀念講清楚，再出幾題類似的考我")}>
              <Sparkles className="size-3.5" />
              請夥伴講解
            </Button>
          </div>
        )}
        <List loading={!list} empty={list?.length === 0 ? "還沒有錯題。做測驗答錯的題目會自動記在這裡，連續答對兩次就畢業。" : null} icon={ClipboardCheck}>
          {(list ?? []).map((m) => (
            <li key={m.id}>
              <MistakeCard
                prompt={m.question.prompt}
                given={m.given}
                answer={showAnswer(m.question)}
                renderText={(t) => <InlineMath text={t} />}
                meta={`錯了 ${m.times} 次${m.rightStreak ? ` · 已連續答對 ${m.rightStreak} 次` : ""}${subjectName(m.subjectId) ? ` · ${subjectName(m.subjectId)}` : ""}`}
                labels={{ given: "你答", answer: "答案", noAnswer: "（沒作答）", resolve: "已經會了" }}
                onResolve={() =>
                  void clearMistake(m.id).then(() => {
                    setMistakes((xs) => xs?.filter((x) => x.id !== m.id) ?? null);
                  })
                }
              />
            </li>
          ))}
        </List>
      </div>
    );
  }

  const list = items ? inSubject(items) : null;
  return (
    <List
      loading={!list}
      icon={tab === "notes" ? NotebookPen : ClipboardCheck}
      empty={list?.length === 0 ? (tab === "notes" ? "還沒有筆記。請夥伴「整理這份講義的重點」或「把這幾份做成期中複習包」，就會存在這裡。" : "還沒有測驗。跟夥伴說「用這份講義出 5 題考我」。") : null}
    >
      {(list ?? []).map((it) => (
        <li key={it.id}>
          <ArtifactCard
            variant="row"
            kind={it.kind}
            title={it.title}
            meta={[kindLine(it.kind, it.size), subjectName(it.subjectId), ago(it.updatedAt)].filter(Boolean).join(" · ")}
            onOpen={() => useStudyDoc.getState().open(it.id)}
            openLabel={`打開「${it.title}」`}
            actions={
              it.kind === "quiz" ? (
                <Badge variant="outline" className="text-[11px] tabular-nums">
                  {it.tries ? `最高 ${Math.round((it.best ?? 0) * 100)} 分` : "還沒做"}
                </Badge>
              ) : (
                <span className="flex items-center opacity-70 group-hover:opacity-100">
                  <IconButton label={`匯出「${it.title}」成 Markdown`} icon={<Download className="size-4" />} className="p-1.5" onClick={() => window.open(exportUrl(it.id), "_blank")} />
                  <IconButton label={`列印「${it.title}」／存成 PDF`} icon={<Printer className="size-4" />} className="p-1.5" onClick={() => window.open(printUrl(it.id), "_blank")} />
                </span>
              )
            }
          />
        </li>
      ))}
    </List>
  );
}

function List({ loading, empty, icon, bare, children }: { loading: boolean; empty: string | null; icon: React.ElementType; bare?: boolean; children: React.ReactNode }) {
  if (loading) return <PageLoadingState compact message="載入中…" />;
  if (empty) {
    // the first sentence is the heading, the rest says what to do
    const [head, ...rest] = empty.split(/(?<=。)/);
    return <PageEmptyState compact icon={icon} title={head.replace(/。$/, "")} description={rest.join("") || undefined} />;
  }
  // a card list (sources) brings its own container; rows are <li>s
  if (bare) return <>{children}</>;
  return <ul className="-mx-1 flex max-h-[min(52vh,440px)] flex-col gap-1 overflow-y-auto px-1">{children}</ul>;
}
