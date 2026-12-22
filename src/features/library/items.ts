"use client";

/** Notes, study packs, quizzes and the mistake log, as the page sees them (/api/study/items, /api/study/mistakes). */

export interface ItemSummary {
  id: string;
  kind: "note" | "pack" | "quiz";
  title: string;
  subjectId: string | null;
  createdAt: number;
  updatedAt: number;
  size: number;
  best?: number | null;
  tries?: number;
}
export interface QuizQuestion {
  id: string;
  type: "single" | "multi" | "truefalse" | "short";
  prompt: string;
  choices?: string[];
  answer?: number | number[] | boolean | string;
  explanation?: string;
  source?: { fileId?: string; name?: string; page?: number };
}
export interface Item {
  id: string;
  kind: "note" | "pack" | "quiz";
  title: string;
  body: string;
  subjectId: string | null;
  questions: QuizQuestion[] | null;
  sources: { fileId?: string; name?: string; page?: number }[];
  createdAt: number;
  updatedAt: number;
}
interface Attempt {
  score: number;
  results: { id: string; correct: boolean; feedback?: string }[];
  answers?: Record<string, unknown>;
}
export interface Mistake {
  id: string;
  subjectId: string | null;
  quizId: string | null;
  question: QuizQuestion;
  given: string;
  times: number;
  rightStreak: number;
  updatedAt: number;
}

/** fetch, with no connection told apart from nothing: null, which every caller already treats as "it did not work" */
const ask = (url: string, init?: RequestInit) => fetch(url, init).catch(() => null);
const json = async <T>(r: Response | null): Promise<T | null> => (r && r.ok ? ((await r.json()) as T) : null);

export const listItems = (kinds: string) => ask(`/api/study/items?kind=${kinds}`).then((r) => json<{ items: ItemSummary[] }>(r));
export const getItem = (id: string) => ask(`/api/study/items/${id}`).then((r) => json<{ item: Item; last?: Attempt | null }>(r));
export const deleteItem = (id: string) => ask(`/api/study/items/${id}`, { method: "DELETE" }).then((r) => !!r?.ok);
export const submitQuiz = (id: string, answers: Record<string, unknown>) =>
  ask(`/api/study/items/${id}/attempt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers }) }).then((r) =>
    json<{ score: number; results: Attempt["results"]; questions: QuizQuestion[] }>(r),
  );
export const listMistakes = () => ask("/api/study/mistakes").then((r) => json<{ mistakes: Mistake[] }>(r));
export const clearMistake = (id: string) => ask(`/api/study/mistakes/${id}`, { method: "DELETE" }).then((r) => !!r?.ok);
export const quizFromMistakes = (subjectId?: string | null) =>
  ask("/api/study/mistakes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subjectId }) }).then((r) =>
    json<{ quiz: { id: string; title: string; count: number } }>(r),
  );

export const exportUrl = (id: string) => `/api/study/items/${id}/export`;
export const printUrl = (id: string) => `/study/print/${id}`;

/** A translator for the `library` catalogue (next-intl's `t`, or `tr("library")`), typed loosely so both fit. */
export type LibT = (key: string, values?: Record<string, string | number>) => string;

/** The kind's name: "Review pack", "Note", "Quiz". */
export const kindName = (kind: Item["kind"] | ItemSummary["kind"], t: LibT) => t(`kind.${kind}`);

/** The one line that says what an artifact is: "Review pack", "Note", or "5 questions" for a quiz. */
export const kindLine = (kind: Item["kind"] | ItemSummary["kind"], t: LibT, size?: number) => (kind === "quiz" && size != null ? t("kind.questions", { count: size }) : kindName(kind, t));

/** "B, C" for an answer, in the question's own terms (for the mistake log). */
export function showAnswer(q: QuizQuestion, t: LibT): string {
  const L = (i: number) => String.fromCharCode(65 + i);
  if (q.answer === undefined) return "";
  if (q.type === "single") return `${L(q.answer as number)}. ${q.choices?.[q.answer as number] ?? ""}`;
  if (q.type === "multi") return (q.answer as number[]).map((i) => `${L(i)}. ${q.choices?.[i] ?? ""}`).join(t("answer.sep"));
  if (q.type === "truefalse") return q.answer ? t("kind.true") : t("kind.false");
  return String(q.answer);
}

export interface KeptSource {
  id: string;
  subjectId: string | null;
  url: string;
  title: string;
  domain: string;
  excerpt: string;
  note: string;
  createdAt: number;
}
export const listKeptSources = () => ask("/api/study/sources").then((r) => json<{ sources: KeptSource[] }>(r));
export const deleteKeptSource = (id: string) => ask(`/api/study/sources/${id}`, { method: "DELETE" }).then((r) => !!r?.ok);
