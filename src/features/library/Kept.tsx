"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";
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
  type LibT,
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

/** "Today", "Yesterday", "3 days ago" */
const agoText = (at: number, t: LibT) => {
  const d = Math.floor((Date.now() - at) / 86_400_000);
  return d <= 0 ? t("kept.ago.today") : d === 1 ? t("kept.ago.yesterday") : t("kept.ago.days", { count: d });
};

const ask = (text: string) => {
  useRoomUi.getState().openPanel("companion");
  void askCompanion(text);
};

export function Kept({ tab, subject }: { tab: Tab; subject?: string | null }) {
  const t = useTranslations("library");
  const tl = t as unknown as LibT;
  const ago = (at: number) => agoText(at, tl);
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
      <List loading={!list} empty={list?.length === 0 ? { title: t("kept.empty.sourcesTitle"), description: t("kept.empty.sourcesDesc") } : null} icon={Globe} bare>
        <ContextCards
          density="compact"
          showHeader={false}
          className="max-h-[min(52vh,440px)] max-w-none overflow-y-auto"
          aria-label={t("kept.sourcesRegion")}
          role="region"
          labels={{ openSource: (source) => t("kept.openSource", { source }) }}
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
                label={t("kept.deleteSource", { title: src.title })}
                icon={<Trash2 className="size-4" />}
                className="p-1.5"
                onClick={() => void deleteKeptSource(src.id).then((ok) => (ok ? setSources((xs) => xs?.filter((x) => x.id !== src.id) ?? null) : void toast.error(t("viewer.deleteFailed"))))}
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
      if (!r) return toast.error(t("kept.noMistakes"));
      useStudyDoc.getState().open(r.quiz.id);
      window.dispatchEvent(new Event("nook:study-changed"));
    };
    return (
      <div className="flex flex-col">
        {list && list.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void review()} disabled={making}>
              {making ? <Loader2 className="size-3.5 animate-spin" /> : <Repeat2 className="size-3.5" />}
              {t("kept.reviewQuiz")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => ask(t("kept.explainAsk"))}>
              <Sparkles className="size-3.5" />
              {t("kept.explain")}
            </Button>
          </div>
        )}
        <List loading={!list} empty={list?.length === 0 ? { title: t("kept.empty.mistakesTitle"), description: t("kept.empty.mistakesDesc") } : null} icon={ClipboardCheck}>
          {(list ?? []).map((m) => (
            <li key={m.id}>
              <MistakeCard
                prompt={m.question.prompt}
                given={m.given}
                answer={showAnswer(m.question, tl)}
                renderText={(text) => <InlineMath text={text} />}
                meta={`${t("kept.wrongTimes", { times: m.times })}${m.rightStreak ? t("kept.rightStreak", { count: m.rightStreak }) : ""}${subjectName(m.subjectId) ? ` · ${subjectName(m.subjectId)}` : ""}`}
                labels={{ given: t("kept.given"), answer: t("kept.answer"), noAnswer: t("kept.noAnswer"), resolve: t("kept.resolve") }}
                onResolve={() =>
                  void clearMistake(m.id).then((ok) => {
                    if (!ok) return void toast.error(t("viewer.deleteFailed"));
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
      empty={
        list?.length === 0
          ? tab === "notes"
            ? { title: t("kept.empty.notesTitle"), description: t("kept.empty.notesDesc") }
            : { title: t("kept.empty.quizzesTitle"), description: t("kept.empty.quizzesDesc") }
          : null
      }
    >
      {(list ?? []).map((it) => (
        <li key={it.id}>
          <ArtifactCard
            variant="row"
            kind={it.kind}
            title={it.title}
            meta={[kindLine(it.kind, tl, it.size), subjectName(it.subjectId), ago(it.updatedAt)].filter(Boolean).join(" · ")}
            onOpen={() => useStudyDoc.getState().open(it.id)}
            openLabel={t("open", { title: it.title })}
            actions={
              it.kind === "quiz" ? (
                <Badge variant="outline" className="text-[11px] tabular-nums">
                  {it.tries ? t("kept.best", { score: Math.round((it.best ?? 0) * 100) }) : t("kept.notTaken")}
                </Badge>
              ) : (
                <span className="flex items-center opacity-70 group-hover:opacity-100">
                  <IconButton label={t("kept.exportItem", { title: it.title })} icon={<Download className="size-4" />} className="p-1.5" onClick={() => window.open(exportUrl(it.id), "_blank")} />
                  <IconButton label={t("kept.printItem", { title: it.title })} icon={<Printer className="size-4" />} className="p-1.5" onClick={() => window.open(printUrl(it.id), "_blank")} />
                </span>
              )
            }
          />
        </li>
      ))}
    </List>
  );
}

function List({
  loading,
  empty,
  icon,
  bare,
  children,
}: {
  loading: boolean;
  empty: { title: string; description?: string } | null;
  icon: React.ElementType;
  bare?: boolean;
  children: React.ReactNode;
}) {
  if (loading) return <PageLoadingState compact message={tr("library")("loading")} />;
  if (empty) return <PageEmptyState compact icon={icon} title={empty.title} description={empty.description} />;
  // a card list (sources) brings its own container; rows are <li>s
  if (bare) return <>{children}</>;
  return <ul className="-mx-1 flex max-h-[min(52vh,440px)] flex-col gap-1 overflow-y-auto px-1">{children}</ul>;
}
