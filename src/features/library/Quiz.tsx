"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { IconButton, toast } from "@yuhuanowo/yunui";
import { QuizCard, type QuizAnswer, type QuizResultItem } from "@yuhuanowo/yunui/ai";
import { MarkdownRenderer } from "@yuhuanowo/yunui/content";
import { exportUrl, getItem, submitQuiz, type Item } from "./items";

/** Text in a question: Markdown with formulas, tight (no paragraph gaps). */
const rich = (s: string) => <MarkdownRenderer blockRemoteImages content={s} className="text-sm [&_.katex]:text-[1em] [&>div>div]:mb-0" />;

/** A quiz from the companion: answer it here, it's graded on the server, wrong ones go to 錯題本. */
export function Quiz({ id, className }: { id: string; className?: string }) {
  const t = useTranslations("library");
  const [item, setItem] = useState<Item | null>(null);
  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>({});
  const [results, setResults] = useState<QuizResultItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    let alive = true;
    void getItem(id).then((r) => {
      if (!alive) return;
      if (!r) return setGone(true);
      setItem(r.item);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  if (gone) return <p className="text-xs text-muted-foreground">{t("quiz.gone")}</p>;
  if (!item?.questions) return <div className="h-24 animate-pulse rounded-2xl border border-border bg-tile" aria-label={t("quiz.loading")} />;

  const submit = async () => {
    setBusy(true);
    const r = await submitQuiz(id, answers);
    setBusy(false);
    if (!r) return toast.error(t("quiz.submitFailed"));
    const byId = new Map(r.questions.map((q) => [q.id, q]));
    setResults(r.results.map((x) => ({ ...x, answer: byId.get(x.id)?.answer, explanation: byId.get(x.id)?.explanation })));
    window.dispatchEvent(new Event("nook:study-changed"));
  };

  return (
    <QuizCard
      className={className}
      title={item.title}
      intro={item.body ? rich(item.body) : undefined}
      questions={item.questions.map((q) => ({
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        choices: q.choices,
        source: q.source?.name ? (q.source.page ? t("quiz.sourcePage", { name: q.source.name, page: q.source.page }) : q.source.name) : undefined,
      }))}
      answers={answers}
      onAnswersChange={setAnswers}
      results={results}
      onSubmit={() => void submit()}
      onRetry={() => {
        setResults(null);
        setAnswers({});
      }}
      submitting={busy}
      renderText={rich}
      labels={{
        questions: (n) => t("quiz.questions", { count: n }),
        submit: t("quiz.submit"),
        submitting: t("quiz.submitting"),
        retry: t("quiz.retry"),
        score: (right, total) => t("quiz.score", { right, total }),
        correct: t("quiz.correct"),
        wrong: t("quiz.wrong"),
        answerIs: t("quiz.answerIs"),
        yourAnswer: t("quiz.yourAnswer"),
        trueLabel: t("quiz.trueLabel"),
        falseLabel: t("quiz.falseLabel"),
        shortPlaceholder: t("quiz.shortPlaceholder"),
        unanswered: (n) => t("quiz.unanswered", { count: n }),
        multiHint: t("quiz.multiHint"),
      }}
      actions={<IconButton label={t("quiz.exportLabel")} icon={<Download className="size-4" />} className="p-1.5" onClick={() => window.open(exportUrl(id), "_blank")} />}
    />
  );
}
