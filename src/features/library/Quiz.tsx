"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { IconButton, toast } from "@yuhuanowo/yunui";
import { QuizCard, type QuizAnswer, type QuizResultItem } from "@yuhuanowo/yunui/ai";
import { MarkdownRenderer } from "@yuhuanowo/yunui/content";
import { exportUrl, getItem, submitQuiz, type Item } from "./items";

const LABELS = {
  questions: (n: number) => `${n} 題`,
  submit: "交卷",
  submitting: "改考卷中…",
  retry: "再做一次",
  score: (r: number, t: number) => `答對 ${r} / ${t}`,
  correct: "答對",
  wrong: "答錯",
  answerIs: "答案",
  yourAnswer: "你的答案",
  trueLabel: "對",
  falseLabel: "錯",
  shortPlaceholder: "寫下你的答案",
  unanswered: (n: number) => `還有 ${n} 題沒答`,
  multiHint: "可以選不只一個",
};

/** Text in a question: Markdown with formulas, tight (no paragraph gaps). */
const rich = (s: string) => <MarkdownRenderer content={s} className="text-sm [&_.katex]:text-[1em] [&>div>div]:mb-0" />;

/** A quiz from the companion: answer it here, it's graded on the server, wrong ones go to 錯題本. */
export function Quiz({ id, className }: { id: string; className?: string }) {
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

  if (gone) return <p className="text-xs text-muted-foreground">這份測驗刪掉了。</p>;
  if (!item?.questions) return <div className="h-24 animate-pulse rounded-2xl border border-border bg-tile" aria-label="測驗載入中" />;

  const submit = async () => {
    setBusy(true);
    const r = await submitQuiz(id, answers);
    setBusy(false);
    if (!r) return toast.error("交卷失敗，再試一次");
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
        source: q.source?.name ? `${q.source.name}${q.source.page ? ` 第 ${q.source.page} 頁` : ""}` : undefined,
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
      labels={LABELS}
      actions={<IconButton label="匯出成 Markdown（含答案）" icon={<Download className="size-4" />} className="p-1.5" onClick={() => window.open(exportUrl(id), "_blank")} />}
    />
  );
}
