import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { quizAttempts, studyChunks, studyItems, studyMistakes, type QuizQuestion } from "@/lib/db/schema";
import type { Lang } from "@/i18n/lang";
import { code, StudyError, studyText } from "./codes";
import { embed } from "./embed";
import { chunk } from "./extract";

/*
 * What the student keeps from studying with the companion: notes, study packs (讀書指南 /
 * 複習包, Markdown with formulas and tables), and quizzes with grading and a mistake log
 * (錯題本). Notes and packs are cut into searchable pieces like the uploaded files.
 */

export type Kind = "note" | "pack" | "quiz";
export type Item = Omit<typeof studyItems.$inferSelect, "userId">;
type Source = { fileId?: string; name?: string; page?: number };

const COLS = {
  id: studyItems.id,
  subjectId: studyItems.subjectId,
  kind: studyItems.kind,
  title: studyItems.title,
  body: studyItems.body,
  questions: studyItems.questions,
  sources: studyItems.sources,
  threadId: studyItems.threadId,
  createdAt: studyItems.createdAt,
  updatedAt: studyItems.updatedAt,
};

/** Index a note or pack's text for search (embedded when there is a model). */
async function index(userId: string, item: { id: string; subjectId: string | null; body: string; title: string }) {
  const db = getServerDb();
  await db.delete(studyChunks).where(eq(studyChunks.itemId, item.id));
  const parts = chunk(`# ${item.title}\n\n${item.body}`);
  if (!parts.length) return;
  const vec = await embed(parts).catch(() => null);
  await db
    .insert(studyChunks)
    .values(
      parts.map((text, ord) => ({ id: randomUUID(), userId, itemId: item.id, subjectId: item.subjectId, page: 1, ord, text, embedding: vec?.vectors[ord] ?? null, embedModel: vec?.model ?? null })),
    );
}

export async function saveDoc(
  userId: string,
  input: { kind: "note" | "pack"; title: string; body: string; subjectId: string | null; sources?: Source[]; threadId?: string | null; id?: string },
): Promise<Item> {
  const db = getServerDb();
  const now = Date.now();
  const id = input.id ?? randomUUID();
  const row = {
    kind: input.kind,
    title: input.title.slice(0, 120),
    body: input.body.slice(0, 200_000),
    subjectId: input.subjectId,
    sources: (input.sources ?? []).slice(0, 40),
    threadId: input.threadId ?? null,
    updatedAt: now,
  };
  if (input.id)
    await db
      .update(studyItems)
      .set(row)
      .where(and(eq(studyItems.userId, userId), eq(studyItems.id, id)));
  else await db.insert(studyItems).values({ id, userId, ...row, createdAt: now });
  // searching finds it once indexed; the item itself is saved either way, but a failed index must be visible to whoever runs the server
  void index(userId, { id, subjectId: input.subjectId, body: row.body, title: row.title }).catch((e) =>
    console.warn(`[nook] indexing study item ${id} for search failed:`, e instanceof Error ? e.message : e),
  );
  return (await getItem(userId, id))!;
}

/** Check a quiz the model wrote: answers that point at real choices, no empty prompts. Pure, for tests. */
export function cleanQuestions(qs: QuizQuestion[]): QuizQuestion[] {
  const out: QuizQuestion[] = [];
  for (const [i, q] of qs.entries()) {
    const prompt = q.prompt?.trim();
    if (!prompt) continue;
    const base = { id: q.id || `q${i + 1}`, prompt, explanation: (q.explanation ?? "").trim(), ...(q.source ? { source: q.source } : {}) };
    if (q.type === "single" || q.type === "multi") {
      const choices = (q.choices ?? []).map((c) => String(c).trim()).filter(Boolean);
      if (choices.length < 2) continue;
      const ans = (Array.isArray(q.answer) ? q.answer : [q.answer]).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < choices.length);
      if (!ans.length) continue;
      out.push(q.type === "single" ? { ...base, type: "single", choices, answer: ans[0] } : { ...base, type: "multi", choices, answer: [...new Set(ans)].sort() });
    } else if (q.type === "truefalse") {
      // i18n: keep
      const a = typeof q.answer === "boolean" ? q.answer : /^(true|對|是|o|t)$/i.test(String(q.answer));
      out.push({ ...base, type: "truefalse", answer: a });
    } else {
      const a = String(q.answer ?? "").trim();
      if (!a) continue;
      out.push({ ...base, type: "short", answer: a });
    }
  }
  // ids must be unique for answers to map back
  const seen = new Set<string>();
  return out.map((q, i) => (seen.has(q.id) ? { ...q, id: `${q.id}-${i + 1}` } : (seen.add(q.id), q))).slice(0, 40);
}

export async function saveQuiz(
  userId: string,
  input: { title: string; intro?: string; questions: QuizQuestion[]; subjectId: string | null; sources?: Source[]; threadId?: string | null },
): Promise<Item> {
  const questions = cleanQuestions(input.questions);
  if (!questions.length) throw new Error("測驗沒有可用的題目（每題要有題目、選項和正確答案）"); // i18n: keep (the model reads it)
  const id = randomUUID();
  const now = Date.now();
  await getServerDb()
    .insert(studyItems)
    .values({
      id,
      userId,
      kind: "quiz",
      title: input.title.slice(0, 120),
      body: (input.intro ?? "").slice(0, 4000),
      questions,
      subjectId: input.subjectId,
      sources: input.sources ?? [],
      threadId: input.threadId ?? null,
      createdAt: now,
      updatedAt: now,
    });
  return (await getItem(userId, id))!;
}

export async function getItem(userId: string, id: string): Promise<Item | null> {
  const [r] = await getServerDb()
    .select(COLS)
    .from(studyItems)
    .where(and(eq(studyItems.userId, userId), eq(studyItems.id, id)));
  return r ?? null;
}

type ItemSummary = Pick<Item, "id" | "kind" | "title" | "subjectId" | "createdAt" | "updatedAt"> & { size: number; best?: number | null; tries?: number };

export async function listItems(userId: string, opts: { kind?: Kind | Kind[]; subjectId?: string | null } = {}): Promise<ItemSummary[]> {
  const kinds = opts.kind ? (Array.isArray(opts.kind) ? opts.kind : [opts.kind]) : null;
  const db = getServerDb();
  const rows = await db
    .select({
      id: studyItems.id,
      kind: studyItems.kind,
      title: studyItems.title,
      subjectId: studyItems.subjectId,
      createdAt: studyItems.createdAt,
      updatedAt: studyItems.updatedAt,
      size: sql<number>`coalesce(jsonb_array_length(${studyItems.questions}), length(${studyItems.body}))`,
    })
    .from(studyItems)
    .where(
      and(
        eq(studyItems.userId, userId),
        ...(kinds ? [inArray(studyItems.kind, kinds)] : []),
        ...(opts.subjectId !== undefined ? [opts.subjectId === null ? isNull(studyItems.subjectId) : eq(studyItems.subjectId, opts.subjectId)] : []),
      ),
    )
    .orderBy(desc(studyItems.updatedAt));
  const quizIds = rows.filter((r) => r.kind === "quiz").map((r) => r.id);
  const best = quizIds.length
    ? await db
        .select({ quizId: quizAttempts.quizId, best: sql<number>`max(${quizAttempts.score})`, tries: sql<number>`count(*)::int` })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.userId, userId), inArray(quizAttempts.quizId, quizIds)))
        .groupBy(quizAttempts.quizId)
    : [];
  const by = new Map(best.map((b) => [b.quizId, b]));
  return rows.map((r) => ({ ...r, size: Number(r.size), ...(r.kind === "quiz" ? { best: by.get(r.id)?.best ?? null, tries: by.get(r.id)?.tries ?? 0 } : {}) }));
}

export async function deleteItem(userId: string, id: string) {
  await getServerDb()
    .delete(studyItems)
    .where(and(eq(studyItems.userId, userId), eq(studyItems.id, id)));
}

/* ------------------------------ grading ------------------------------ */

export type Answer = number | number[] | boolean | string | null;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/\s/g, "")
    .replace(/、/g, ",")
    // 1,000 is 1000; a list like 1,2 stays one
    .replace(/(?<![\d,])\d{1,3}(?:,\d{3})+(?![\d,])/g, (n) => n.replaceAll(",", ""))
    // between digits a mark is part of the number: 3.14 is not 314
    .replace(/[，。,.、；;：:！!？?「」『』"'`()（）$\\]/g, (c, at: number, all: string) => (/[.,:、]/.test(c) && /\d/.test(all[at - 1] ?? "") && /\d/.test(all[at + 1] ?? "") ? c : ""));

/** Spaced repetition (Leitner): box 0 → 1 day, then 3, 7, 14 days. Pure, for tests. */
export const BOX_DAYS = [1, 3, 7, 14];
export const dueIn = (box: number, now = Date.now()) => now + BOX_DAYS[Math.min(box, BOX_DAYS.length - 1)] * 86_400_000;

/** Exact grading for closed questions; short answers match when equal after normalising. Pure, for tests. */
export function gradeLocal(q: QuizQuestion, a: Answer): boolean | null {
  if (a === null || a === undefined || a === "") return false;
  if (q.type === "single") return Number(a) === q.answer;
  if (q.type === "multi") {
    const want = [...(q.answer as number[])].sort().join(",");
    return (Array.isArray(a) ? [...a].sort().join(",") : "") === want;
  }
  if (q.type === "truefalse") return a === q.answer;
  // short: an exact (normalised) match is right; anything else needs a reader
  return norm(String(a)) === norm(String(q.answer)) ? true : null;
}

/** Short answers that aren't an exact match: the fast model judges meaning, with a one-line reason. */
async function gradeShort(items: { q: QuizQuestion; a: string }[], lang: Lang): Promise<Map<string, { correct: boolean; feedback: string }>> {
  const out = new Map<string, { correct: boolean; feedback: string }>();
  if (!items.length) return out;
  const [{ structured }, { langLine }] = await Promise.all([import("@/lib/agent/fast"), import("@/lib/agent/prompt")]);
  // i18n: keep (the model reads it)
  const prompt = items.map(({ q, a }, i) => `#${i + 1} id=${q.id}\n題目：${q.prompt}\n標準答案：${q.answer}\n學生答案：${a}`).join("\n\n");
  const schema = {
    type: "object",
    properties: {
      results: {
        type: "array",
        items: { type: "object", properties: { id: { type: "string" }, correct: { type: "boolean" }, feedback: { type: "string" } }, required: ["id", "correct", "feedback"] },
      },
    },
    required: ["results"],
  };
  const { value } = await structured<{ results: { id: string; correct: boolean; feedback: string }[] }>(prompt, schema, {
    // i18n: keep (the model reads it)
    system: "你是改考卷的老師。判斷學生的簡答是否和標準答案意思相同（同義、換句話說、單位寫法不同都算對；關鍵概念錯或缺就算錯）。feedback 用一句話說明為什麼（" + langLine(lang) + "）。",
    timeoutMs: 45_000,
  }).catch(() => ({ value: null }));
  for (const r of value?.results ?? []) out.set(r.id, { correct: !!r.correct, feedback: r.feedback ?? "" });
  return out;
}

// i18n: keep-block (the grader model reads these)
const show = (q: QuizQuestion, a: Answer): string => {
  if (a === null || a === undefined || a === "") return "（沒作答）";
  if (q.type === "single") return q.choices?.[Number(a)] ?? String(a);
  if (q.type === "multi") return (Array.isArray(a) ? a : []).map((i) => q.choices?.[i] ?? i).join("、");
  if (q.type === "truefalse") return a ? "對" : "錯";
  return String(a);
};

interface Graded {
  attemptId: string;
  score: number;
  results: { id: string; correct: boolean; feedback?: string }[];
}

/** Grade an attempt, keep it, and update the mistake log (a right answer counts toward clearing a mistake). */
export async function gradeQuiz(userId: string, quizId: string, answers: Record<string, Answer>, lang: Lang = "zh-TW"): Promise<Graded> {
  const quiz = await getItem(userId, quizId);
  if (!quiz || quiz.kind !== "quiz" || !quiz.questions) throw new StudyError(code("quizNotFound"), "找不到這份測驗"); // i18n: keep
  const qs = quiz.questions;
  const local = qs.map((q) => ({ q, ok: gradeLocal(q, answers[q.id] ?? null) }));
  const judged = await gradeShort(
    local.filter((x) => x.ok === null).map((x) => ({ q: x.q, a: String(answers[x.q.id] ?? "") })),
    lang,
  );
  const results = local.map(({ q, ok }) => {
    if (ok !== null) return { id: q.id, correct: ok };
    const j = judged.get(q.id);
    // without a reader, a non-exact short answer is marked for the student to check
    return j ? { id: q.id, correct: j.correct, feedback: j.feedback } : { id: q.id, correct: false, feedback: studyText(lang, code("gradeManual")) };
  });
  const score = Math.round((results.filter((r) => r.correct).length / Math.max(1, results.length)) * 100) / 100;
  const db = getServerDb();
  const attemptId = randomUUID();
  const now = Date.now();
  await db.insert(quizAttempts).values({ id: attemptId, userId, quizId, answers, results, score, createdAt: now });

  // 錯題本: wrong → add (or count again); right on a question already logged → streak, cleared after two
  const open = await db
    .select({ id: studyMistakes.id, question: studyMistakes.question, rightStreak: studyMistakes.rightStreak, times: studyMistakes.times, box: studyMistakes.box })
    .from(studyMistakes)
    .where(and(eq(studyMistakes.userId, userId), isNull(studyMistakes.resolvedAt)));
  const key = (q: QuizQuestion) => norm(q.prompt).slice(0, 200);
  const byKey = new Map(open.map((m) => [key(m.question), m]));
  for (const [i, r] of results.entries()) {
    const q = qs[i];
    const m = byKey.get(key(q));
    if (!r.correct) {
      if (m)
        await db
          .update(studyMistakes)
          // missed (again): back to the first box, due tomorrow
          .set({ times: m.times + 1, rightStreak: 0, box: 0, dueAt: dueIn(0, now), given: show(q, answers[q.id] ?? null), updatedAt: now })
          .where(eq(studyMistakes.id, m.id));
      else
        await db
          .insert(studyMistakes)
          .values({ id: randomUUID(), userId, subjectId: quiz.subjectId, quizId, question: q, given: show(q, answers[q.id] ?? null), box: 0, dueAt: dueIn(0, now), createdAt: now, updatedAt: now });
    } else if (m) {
      const streak = m.rightStreak + 1;
      const box = (m.box ?? 0) + 1;
      await db
        .update(studyMistakes)
        .set({ rightStreak: streak, box, dueAt: dueIn(box, now), updatedAt: now, ...(streak >= 2 ? { resolvedAt: now } : {}) })
        .where(eq(studyMistakes.id, m.id));
    }
  }
  return { attemptId, score, results };
}

export async function lastAttempt(userId: string, quizId: string) {
  const [a] = await getServerDb()
    .select({ id: quizAttempts.id, answers: quizAttempts.answers, results: quizAttempts.results, score: quizAttempts.score, createdAt: quizAttempts.createdAt })
    .from(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), eq(quizAttempts.quizId, quizId)))
    .orderBy(desc(quizAttempts.createdAt))
    .limit(1);
  return a ?? null;
}

export async function listMistakes(userId: string, opts: { subjectId?: string | null; resolved?: boolean; limit?: number; dueBy?: number } = {}) {
  return getServerDb()
    .select({
      id: studyMistakes.id,
      subjectId: studyMistakes.subjectId,
      quizId: studyMistakes.quizId,
      question: studyMistakes.question,
      given: studyMistakes.given,
      times: studyMistakes.times,
      rightStreak: studyMistakes.rightStreak,
      resolvedAt: studyMistakes.resolvedAt,
      dueAt: studyMistakes.dueAt,
      box: studyMistakes.box,
      updatedAt: studyMistakes.updatedAt,
    })
    .from(studyMistakes)
    .where(
      and(
        eq(studyMistakes.userId, userId),
        opts.resolved ? sql`${studyMistakes.resolvedAt} is not null` : isNull(studyMistakes.resolvedAt),
        ...(opts.dueBy !== undefined ? [sql`coalesce(${studyMistakes.dueAt}, 0) <= ${opts.dueBy}`] : []),
        ...(opts.subjectId !== undefined ? [opts.subjectId === null ? isNull(studyMistakes.subjectId) : eq(studyMistakes.subjectId, opts.subjectId)] : []),
      ),
    )
    .orderBy(desc(studyMistakes.times), asc(studyMistakes.updatedAt))
    .limit(opts.limit ?? 100);
}

export async function resolveMistake(userId: string, id: string) {
  await getServerDb()
    .update(studyMistakes)
    .set({ resolvedAt: Date.now(), updatedAt: Date.now() })
    .where(and(eq(studyMistakes.userId, userId), eq(studyMistakes.id, id)));
}

/** A review quiz straight from the mistake log (no model needed): the most-missed open ones first. */
export async function quizFromMistakes(userId: string, opts: { subjectId?: string | null; n?: number; dueOnly?: boolean; lang?: Lang } = {}): Promise<Item | null> {
  // the ones due for review first, then the most-missed of the rest
  const n = opts.n ?? 10;
  const due = await listMistakes(userId, { subjectId: opts.subjectId, limit: n, dueBy: Date.now() });
  const ms = opts.dueOnly || due.length >= n ? due : [...due, ...(await listMistakes(userId, { subjectId: opts.subjectId, limit: n })).filter((m) => !due.some((d) => d.id === m.id))].slice(0, n);
  if (!ms.length) return null;
  const lang = opts.lang ?? "zh-TW";
  return saveQuiz(userId, {
    title: studyText(lang, code("mistakeQuizTitle", { count: ms.length })),
    intro: studyText(lang, code("mistakeQuizIntro")),
    questions: ms.map((m, i) => ({ ...m.question, id: `m${i + 1}` })),
    subjectId: opts.subjectId ?? null,
  });
}

/** A note, pack or quiz as a Markdown file (quizzes: questions, then an answer key). */
export function toMarkdown(item: Item, subject?: string, lang: Lang = "zh-TW"): string {
  const T = (key: string, params?: Record<string, string | number>) => studyText(lang, code(key, params));
  const head = `# ${item.title}\n\n${subject ? `${T("mdSubject", { name: subject })}${T("mdGap")}` : ""}${new Date(item.updatedAt).toLocaleDateString(lang === "en" ? "en-US" : "zh-TW")}\n\n`;
  const src = item.sources.length
    ? `\n\n---\n\n${T("mdSources", { list: item.sources.map((s) => `${s.name ?? s.fileId ?? ""}${s.page ? T("mdPage", { page: s.page }) : ""}`).join(T("mdSep")) })}\n`
    : "";
  if (item.kind !== "quiz") return head + item.body + src;
  const qs = item.questions ?? [];
  const body = qs
    .map((q, i) => {
      const opts =
        q.type === "single" || q.type === "multi"
          ? "\n" + (q.choices ?? []).map((c, k) => `   ${String.fromCharCode(65 + k)}. ${c}`).join("\n")
          : q.type === "truefalse"
            ? `\n   ${T("mdTrueFalse")}`
            : "\n   ＿＿＿＿＿＿＿＿";
      return `${i + 1}. ${q.prompt}${opts}`;
    })
    .join("\n\n");
  const key = qs
    .map((q, i) => {
      const a =
        q.type === "single"
          ? String.fromCharCode(65 + (q.answer as number))
          : q.type === "multi"
            ? (q.answer as number[]).map((k) => String.fromCharCode(65 + k)).join(T("mdSep"))
            : q.type === "truefalse"
              ? q.answer
                ? T("mdTrue")
                : T("mdFalse")
              : String(q.answer);
      return `${i + 1}. ${a}${q.explanation ? `${T("mdGap")}${q.explanation}` : ""}`;
    })
    .join("\n");
  return `${head}${item.body ? item.body + "\n\n" : ""}${body}\n\n---\n\n## ${T("mdAnswers")}\n\n${key}${src}`;
}
