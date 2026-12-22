import { createTranslator } from "next-intl";
import type { Lang } from "@/i18n/lang";
import { MESSAGES } from "@/i18n/messages";

/*
 * Display text the study library stores in the database (a job's title, step labels, step details and
 * error; a file's error) as a stable code instead of a sentence: "@stepOcrPage?page=3". Routes turn a
 * code into the request's language (`studyText`); a row written before this existed holds plain Chinese
 * and passes through as it is. Text the MODEL reads never goes through here.
 */

type Params = Record<string, string | number>;

/** A code for `study.<key>` with optional parameters. */
export function code(key: string, params?: Params): string {
  const q = params ? new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString() : "";
  return q ? `@${key}?${q}` : `@${key}`;
}

/** Parse a stored string: its key and parameters, or null when it's plain text (an old row, or a file name). */
export function parseCode(s: string | null | undefined): { key: string; params: Params } | null {
  const m = typeof s === "string" ? /^@([A-Za-z][A-Za-z0-9]*)(?:\?([\s\S]*))?$/.exec(s) : null;
  if (!m) return null;
  const params: Params = {};
  for (const [k, v] of new URLSearchParams(m[2] ?? "")) params[k] = k !== "name" && /^\d{1,9}$/.test(v) ? Number(v) : v;
  return { key: m[1], params };
}

/** An error whose `text` is a code for the student; its `message` stays Chinese for the model and the logs. */
export class StudyError extends Error {
  constructor(
    public text: string,
    message: string,
  ) {
    super(message);
  }
}

function has(lang: Lang, key: string): boolean {
  return typeof (MESSAGES[lang] as unknown as { study?: Record<string, unknown> }).study?.[key] === "string";
}

/** A stored string in a language: a code becomes that language's sentence, anything else is returned as it is. */
export function studyText(lang: Lang, s: string): string;
export function studyText(lang: Lang, s: string | null | undefined): string | null;
export function studyText(lang: Lang, s: string | null | undefined): string | null {
  if (s == null) return null;
  const c = parseCode(s);
  if (!c || !has(lang, c.key)) return s;
  const t = createTranslator({ locale: lang, messages: MESSAGES[lang], namespace: "study", onError: () => {} }) as unknown as (k: string, v?: Params) => string;
  return t(c.key, c.params);
}

type Steps = { label: string; state: string; detail?: string }[];
type JobLike = { title: string; error: string | null; steps: Steps };

/** A job row as the page should see it. */
export function localizeJob<T extends JobLike>(lang: Lang, j: T): T {
  return {
    ...j,
    title: studyText(lang, j.title),
    error: studyText(lang, j.error),
    steps: j.steps.map((s) => ({ ...s, label: studyText(lang, s.label), ...(s.detail ? { detail: studyText(lang, s.detail) } : {}) })),
  };
}

/** A file row as the page should see it (its error). */
export function localizeFile<T extends { error: string | null }>(lang: Lang, f: T): T {
  return { ...f, error: studyText(lang, f.error) };
}
