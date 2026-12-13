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
export interface Attempt {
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

const json = async <T>(r: Response | null): Promise<T | null> => (r && r.ok ? ((await r.json()) as T) : null);

export const listItems = (kinds: string) => fetch(`/api/study/items?kind=${kinds}`).then((r) => json<{ items: ItemSummary[] }>(r));
export const getItem = (id: string) => fetch(`/api/study/items/${id}`).then((r) => json<{ item: Item; last?: Attempt | null }>(r));
export const deleteItem = (id: string) => fetch(`/api/study/items/${id}`, { method: "DELETE" });
export const submitQuiz = (id: string, answers: Record<string, unknown>) =>
  fetch(`/api/study/items/${id}/attempt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers }) }).then((r) =>
    json<{ score: number; results: Attempt["results"]; questions: QuizQuestion[] }>(r),
  );
export const listMistakes = () => fetch("/api/study/mistakes").then((r) => json<{ mistakes: Mistake[] }>(r));
export const clearMistake = (id: string) => fetch(`/api/study/mistakes/${id}`, { method: "DELETE" });
export const quizFromMistakes = (subjectId?: string | null) =>
  fetch("/api/study/mistakes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subjectId }) }).then((r) =>
    json<{ quiz: { id: string; title: string; count: number } }>(r),
  );

export const exportUrl = (id: string) => `/api/study/items/${id}/export`;
export const printUrl = (id: string) => `/study/print/${id}`;

export const KIND_LABEL = { note: "筆記", pack: "複習包", quiz: "測驗" } as const;

/** The one line that says what an artifact is: "複習包", "筆記", or "5 題" for a quiz. */
export const kindLine = (kind: Item["kind"] | ItemSummary["kind"], size?: number) => (kind === "quiz" && size != null ? `${size} 題` : KIND_LABEL[kind]);

/** "B、C" for an answer, in the question's own terms (for the mistake log). */
export function showAnswer(q: QuizQuestion): string {
  const L = (i: number) => String.fromCharCode(65 + i);
  if (q.answer === undefined) return "";
  if (q.type === "single") return `${L(q.answer as number)}. ${q.choices?.[q.answer as number] ?? ""}`;
  if (q.type === "multi") return (q.answer as number[]).map((i) => `${L(i)}. ${q.choices?.[i] ?? ""}`).join("、");
  if (q.type === "truefalse") return q.answer ? "對" : "錯";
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
export const listKeptSources = () => fetch("/api/study/sources").then((r) => json<{ sources: KeptSource[] }>(r));
export const deleteKeptSource = (id: string) => fetch(`/api/study/sources/${id}`, { method: "DELETE" });
