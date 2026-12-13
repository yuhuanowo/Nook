"use client";

import * as React from "react";
import { Check, ClipboardCheck, FileText, X } from "lucide-react";
import { cn } from "../lib/cn";
import { Badge, Button, Input } from "../primitives";
import { Checkbox } from "../primitives/checkbox";
import { RadioGroup, RadioGroupItem } from "../primitives/radio-group";
import { IconTile } from "../patterns/brand-icons";

/*
 * QuizCard: an interactive quiz an assistant made (single choice, multiple choice, true/false,
 * short answer). The host owns the data and grading: it passes questions without answers,
 * keeps the answers (controlled), submits, and passes back results with the correct answer and
 * an explanation per question. Prompts and explanations can be rich (renderText, e.g. Markdown
 * with math). Every visible string has an English default and a `labels` override.
 *
 * ArtifactCard: a compact card for something an assistant produced (a note, a study guide, a
 * report), with a leading tile, a title, a meta line and host actions.
 */

export type QuizAnswer = number | number[] | boolean | string | null;

export interface QuizQuestionView {
  id: string;
  type: "single" | "multi" | "truefalse" | "short";
  prompt: string;
  choices?: string[];
  /** where it came from ("講義.pdf p.3"), shown small under the prompt */
  source?: React.ReactNode;
}

export interface QuizResultItem {
  id: string;
  correct: boolean;
  /** the correct answer, in the question's own terms (index / indexes / boolean / text) */
  answer?: QuizAnswer;
  explanation?: string;
  /** a grader's note (short answers) */
  feedback?: string;
}

export interface QuizCardLabels {
  questions?: (n: number) => string;
  submit?: string;
  submitting?: string;
  retry?: string;
  score?: (right: number, total: number) => string;
  correct?: string;
  wrong?: string;
  answerIs?: string;
  yourAnswer?: string;
  trueLabel?: string;
  falseLabel?: string;
  shortPlaceholder?: string;
  unanswered?: (n: number) => string;
  multiHint?: string;
}

const DEFAULT_LABELS: Required<QuizCardLabels> = {
  questions: (n) => `${n} questions`,
  submit: "Submit",
  submitting: "Grading…",
  retry: "Try again",
  score: (r, t) => `${r} / ${t} correct`,
  correct: "Correct",
  wrong: "Incorrect",
  answerIs: "Answer",
  yourAnswer: "Your answer",
  trueLabel: "True",
  falseLabel: "False",
  shortPlaceholder: "Your answer",
  unanswered: (n) => `${n} unanswered`,
  multiHint: "Select all that apply",
};

export interface QuizCardProps {
  title: React.ReactNode;
  intro?: React.ReactNode;
  questions: QuizQuestionView[];
  answers: Record<string, QuizAnswer>;
  onAnswersChange: (answers: Record<string, QuizAnswer>) => void;
  /** set after grading: answers lock and each question shows right / wrong, the answer and the explanation */
  results?: QuizResultItem[] | null;
  onSubmit: () => void;
  onRetry?: () => void;
  submitting?: boolean;
  /** render a prompt / choice / explanation (Markdown, math); plain text by default */
  renderText?: (text: string) => React.ReactNode;
  /** extra controls in the header (export, open in a panel…) */
  actions?: React.ReactNode;
  labels?: QuizCardLabels;
  className?: string;
}

const letter = (i: number) => String.fromCharCode(65 + i);

export function QuizCard({ title, intro, questions, answers, onAnswersChange, results, onSubmit, onRetry, submitting, renderText, actions, labels, className }: QuizCardProps) {
  const L = { ...DEFAULT_LABELS, ...labels };
  const text = (s: string) => (renderText ? renderText(s) : s);
  const graded = !!results;
  const byId = new Map((results ?? []).map((r) => [r.id, r]));
  const set = (id: string, v: QuizAnswer) => onAnswersChange({ ...answers, [id]: v });
  const missing = questions.filter((q) => answers[q.id] === undefined || answers[q.id] === null || answers[q.id] === "" || (Array.isArray(answers[q.id]) && !(answers[q.id] as number[]).length)).length;
  const right = (results ?? []).filter((r) => r.correct).length;

  return (
    <section className={cn("rounded-2xl border border-border bg-card text-card-foreground", className)} data-yunui="quiz-card">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <IconTile size={32}>
          <ClipboardCheck />
        </IconTile>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground">{L.questions(questions.length)}</p>
        </div>
        {graded && (
          <Badge variant={right === questions.length ? "success" : "outline"} className="shrink-0 tabular-nums">
            {L.score(right, questions.length)}
          </Badge>
        )}
        {actions}
      </header>
      {intro != null && <div className="px-4 pt-3 text-sm text-muted-foreground">{intro}</div>}
      <ol className="flex flex-col divide-y divide-border">
        {questions.map((q, i) => {
          const r = byId.get(q.id);
          const a = answers[q.id];
          const name = `quiz-${q.id}`;
          return (
            <li key={q.id} className="px-4 py-4" data-state={r ? (r.correct ? "correct" : "wrong") : undefined}>
              <div className="flex items-start gap-2">
                <span className="mt-0.5 w-5 shrink-0 text-sm font-medium text-muted-foreground tabular-nums">{i + 1}.</span>
                <div className="min-w-0 flex-1 text-sm leading-relaxed [&_p]:m-0">{text(q.prompt)}</div>
                {r && (
                  <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium", r.correct ? "text-success" : "text-error")}>
                    {r.correct ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
                    {r.correct ? L.correct : L.wrong}
                  </span>
                )}
              </div>
              {q.source != null && <p className="mt-1 pl-7 text-[11px] text-muted-foreground">{q.source}</p>}
              <div className="mt-3 pl-7">
                {q.type === "single" || q.type === "truefalse" ? (
                  <RadioGroup
                    value={a === null || a === undefined ? "" : String(q.type === "truefalse" ? (a ? 1 : 0) : a)}
                    onValueChange={(v) => set(q.id, q.type === "truefalse" ? v === "1" : Number(v))}
                    disabled={graded}
                    aria-label={q.prompt.slice(0, 80)}
                    className="gap-1.5"
                  >
                    {(q.type === "truefalse" ? [L.trueLabel, L.falseLabel] : (q.choices ?? [])).map((c, k) => {
                      const value = q.type === "truefalse" ? (k === 0 ? 1 : 0) : k;
                      const chosen = q.type === "truefalse" ? a === (k === 0) : a === k;
                      const isAnswer = r?.answer !== undefined && (q.type === "truefalse" ? r.answer === (k === 0) : r.answer === k);
                      return (
                        <Option key={k} id={`${name}-${k}`} chosen={chosen} isAnswer={graded && isAnswer} wrongPick={graded && chosen && !isAnswer} mark={q.type === "single" ? letter(k) : undefined}>
                          <RadioGroupItem value={String(value)} id={`${name}-${k}`} className="mt-0.5 shrink-0" />
                          <span className="min-w-0 flex-1 [&_p]:m-0">{q.type === "single" ? text(c as string) : c}</span>
                        </Option>
                      );
                    })}
                  </RadioGroup>
                ) : q.type === "multi" ? (
                  <div className="flex flex-col gap-1.5" role="group" aria-label={`${q.prompt.slice(0, 60)} · ${L.multiHint}`}>
                    <p className="text-[11px] text-muted-foreground">{L.multiHint}</p>
                    {(q.choices ?? []).map((c, k) => {
                      const list = Array.isArray(a) ? a : [];
                      const chosen = list.includes(k);
                      const isAnswer = Array.isArray(r?.answer) && (r!.answer as number[]).includes(k);
                      return (
                        <Option key={k} id={`${name}-${k}`} chosen={chosen} isAnswer={graded && isAnswer} wrongPick={graded && chosen && !isAnswer} mark={letter(k)}>
                          <Checkbox id={`${name}-${k}`} checked={chosen} disabled={graded} onCheckedChange={(on) => set(q.id, on ? [...list, k].sort() : list.filter((x) => x !== k))} className="mt-0.5 shrink-0" />
                          <span className="min-w-0 flex-1 [&_p]:m-0">{text(c)}</span>
                        </Option>
                      );
                    })}
                  </div>
                ) : (
                  <Input value={typeof a === "string" ? a : ""} onChange={(e) => set(q.id, e.target.value)} disabled={graded} placeholder={L.shortPlaceholder} aria-label={`${i + 1}. ${q.prompt.slice(0, 60)}`} className="h-9" />
                )}
              </div>
              {r && (
                <div className={cn("mt-3 ml-7 rounded-lg border px-3 py-2 text-sm", r.correct ? "border-success-soft bg-success-soft" : "border-error-soft bg-error-soft")}>
                  {q.type === "short" && r.answer !== undefined && (
                    <p className="text-xs">
                      <span className="font-medium">{L.answerIs}：</span>
                      {String(r.answer)}
                    </p>
                  )}
                  {r.feedback && <p className="text-xs text-muted-foreground">{r.feedback}</p>}
                  {r.explanation && <div className="mt-1 text-[13px] leading-relaxed text-foreground/90 [&_p]:m-0">{text(r.explanation)}</div>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <footer className="flex items-center justify-end gap-3 border-t border-border px-4 py-3">
        {!graded && missing > 0 && <span className="mr-auto text-xs text-muted-foreground">{L.unanswered(missing)}</span>}
        {graded ? (
          onRetry && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              {L.retry}
            </Button>
          )
        ) : (
          <Button size="sm" variant="primary" onClick={onSubmit} disabled={submitting}>
            {submitting ? L.submitting : L.submit}
          </Button>
        )}
      </footer>
    </section>
  );
}

function Option({ id, chosen, isAnswer, wrongPick, mark, children }: { id: string; chosen: boolean; isAnswer: boolean; wrongPick: boolean; mark?: string; children: React.ReactNode }) {
  return (
    <label
      htmlFor={id}
      data-state={isAnswer ? "answer" : wrongPick ? "wrong" : chosen ? "chosen" : undefined}
      className={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors",
        "border-border hover:bg-muted/40 has-[:disabled]:cursor-default has-[:disabled]:hover:bg-transparent",
        chosen && "border-foreground/40 bg-muted/40",
        isAnswer && "border-[color:var(--success)] bg-success-soft",
        wrongPick && "border-[color:var(--error)] bg-error-soft",
      )}
    >
      {mark && <span className="mt-px w-4 shrink-0 text-xs font-medium text-muted-foreground">{mark}</span>}
      {children}
    </label>
  );
}

export interface ArtifactCardProps {
  title: React.ReactNode;
  /** "Study guide · 12 sections" */
  meta?: React.ReactNode;
  /** the leading mark (an icon); a document icon by default */
  icon?: React.ReactNode;
  /** host actions (open, export…) */
  actions?: React.ReactNode;
  onOpen?: () => void;
  openLabel?: string;
  className?: string;
}

/** A compact card for something an assistant produced: a note, a study guide, a report. */
export function ArtifactCard({ title, meta, icon, actions, onOpen, openLabel, className }: ArtifactCardProps) {
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-card-foreground", className)} data-yunui="artifact-card">
      <IconTile size={36}>{icon ?? <FileText />}</IconTile>
      {onOpen ? (
        <button type="button" onClick={onOpen} aria-label={openLabel} className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="block truncate text-sm font-medium">{title}</span>
          {meta != null && <span className="block truncate text-xs text-muted-foreground">{meta}</span>}
        </button>
      ) : (
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          {meta != null && <p className="truncate text-xs text-muted-foreground">{meta}</p>}
        </div>
      )}
      {actions != null && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}
