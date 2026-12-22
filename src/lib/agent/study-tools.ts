import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import type { QuizQuestion } from "@/lib/db/schema";
import { getItem, lastAttempt, listItems, listMistakes, saveDoc, saveQuiz } from "@/lib/study/items";
import { fileBytes, getFile, listFiles, readPages, searchLibrary, subjectNames } from "@/lib/study/library";
import { pageViews, type PageView } from "@/lib/study/page-views";
import { listSources, saveSource, sourceText } from "@/lib/study/sources";
import { errorText } from "@/i18n/errors";
import { logFailure } from "@/lib/log";
import { code, StudyError, studyText } from "@/lib/study/codes";
import { CUT, looksCut } from "./cut";
import type { Artifact, Step } from "./protocol";
import { traditional } from "./traditional";

/*
 * The study tools the companion uses — reading the subject folders, saving notes and study
 * packs, making quizzes, the mistake log — shared by the conversation (session.ts) and the
 * background worker (jobs: "把這三份講義整理成期中複習包"). The caller says how a step is shown
 * and where a saved thing goes (the thread, or the job's result).
 */

const SourceRef = z.object({ fileId: z.string().max(80).optional(), name: z.string().max(200).optional(), page: z.number().int().min(1).optional() });

interface StudyToolCtx {
  threadId: string | null;
  callId: (name: string) => string;
  step: (s: Step) => void;
  say: (v: unknown, isError?: boolean) => { content: { type: "text"; text: string }[]; isError?: boolean };
  artifact: (a: Artifact) => void;
  subjectIdOf: (name?: string) => Promise<string | null>;
  /** a page the answer leans on: shown as a citation under the reply */
  cite?: (url: string, title?: string) => void;
  /** pages that were really handed over (a call can stop early at the length limit) */
  onRead?: (id: string, from: number, to: number) => void;
  /** whether the model answering now can look at pictures */
  sees?: () => Promise<boolean>;
  /** the model's context, in tokens, when known */
  context?: () => number | undefined;
  /** the whole text to save: the sections handed in before, and this end of it */
  assemble?: (markdown: string) => string;
  /** why nothing may be saved yet (the background worker: pages left to read), or null */
  holdSave?: () => string | null;
}

/** Page pictures in one tool result, and in one session: they stay in the conversation, so it goes by the model's context (about 1,000 tokens each, and a request holds only so many). Past it, text only, and it says so. */
const VIEWS_A_CALL = 6;
const viewsASession = (context = 200_000) => (context >= 500_000 ? 400 : 90);

export function studyTools(ownerId: string, ctx: StudyToolCtx) {
  let shown = 0;
  const subjectIdOf = ctx.subjectIdOf;
  return [
    tool(
      "list_materials",
      "看學生科目資料夾裡的檔案（講義、投影片、筆記照片、錄音逐字稿）：每個檔案的 id、名稱、科目、頁數、狀態。subject 給科目名稱只看那一科。",
      { subject: z.string().max(40).optional() },
      async (a) => {
        const subs = await subjectNames(ownerId);
        const sid = a.subject ? [...subs].find(([, n]) => n === a.subject)?.[0] : undefined;
        const files = (await listFiles(ownerId, a.subject ? (sid ?? "__none__") : undefined)).map((f) => ({
          id: f.id,
          name: f.name,
          subject: f.subjectId ? (subs.get(f.subjectId) ?? "未分類") : "未分類",
          kind: f.kind,
          pages: f.pages,
          status: f.status === "processing" ? "讀取中" : f.status === "failed" ? `讀不出來：${f.error ?? ""}` : "可以讀",
          ocrPages: f.pageInfo.filter((x) => x.method === "ocr").length,
        }));
        ctx.step({
          id: ctx.callId("list_materials"),
          name: "list_materials",
          status: "done",
          input: a,
          summary: a.subject ? code("stepListMaterials", { subject: a.subject, count: files.length }) : code("stepListMaterialsAll", { count: files.length }),
        });
        return ctx.say(files.length ? files : "資料夾是空的。請學生在「資料」面板上傳講義、投影片或筆記照片。");
      },
      { annotations: { readOnlyHint: true } },
    ),
    tool(
      "read_material",
      "讀一個檔案的內容（Markdown，按頁）。from/to 是頁碼（含），一次最多約 12000 字、6 張頁面圖；more=true 表示後面還有，從 to 的下一頁接著讀。PDF 裡有圖的頁會附上那一頁的畫面：電路圖、圖表、公式和元件數值以畫面為準（抽出來的文字常漏掉圖、公式會亂）。引用時寫出檔名和頁碼。",
      { id: z.string().min(1), from: z.number().int().min(1).optional(), to: z.number().int().min(1).optional() },
      async (a) => {
        try {
          const from = a.from ?? 1;
          // a file just attached in the chat may still be reading (OCR, a long PDF): wait for it, up to two minutes
          for (let waited = 0; waited < 120_000; waited += 2000) {
            const f = await getFile(ownerId, a.id);
            if (!f || f.status !== "processing") break;
            await new Promise((ok) => setTimeout(ok, 2000));
          }
          let to = Math.max(from, a.to ?? from + 4);
          let views: PageView[] = [];
          let note: string | undefined;
          const file = await getFile(ownerId, a.id);
          if (file?.kind === "pdf" && (await ctx.sees?.())) {
            if (shown >= viewsASession(ctx.context?.()))
              note = "這個對話看過的頁面圖已經很多，這次只有文字；圖裡的內容不確定就直說，不要猜。"; // i18n: keep
            else {
              const got = await fileBytes(ownerId, a.id);
              // a page that can't be drawn is still read as text
              const v = got && (await pageViews(got.bytes, from, to, VIEWS_A_CALL).catch(logFailure("drawing pages for the companion")));
              if (v) ({ views, to } = v);
            }
          } else if (file?.kind === "slides") note = "這是 .pptx，只讀得到文字，投影片裡的圖看不到；需要圖就請學生匯出成 PDF 再上傳。"; // i18n: keep
          const r = await readPages(ownerId, a.id, from, to);
          views = views.filter((v) => v.page <= r.to);
          shown += views.length;
          ctx.onRead?.(a.id, r.from, r.to);
          ctx.step({ id: ctx.callId("read_material"), name: "read_material", status: "done", input: a, summary: code("stepReadMaterial", { name: r.file.name, from: r.from, to: r.to }) });
          const said = ctx.say(note ? { ...r, note } : r);
          // i18n: keep (the model reads the captions)
          return {
            ...said,
            content: [
              ...said.content,
              ...views.flatMap((v) => [
                { type: "text" as const, text: `第 ${v.page} 頁的畫面：` },
                { type: "image" as const, data: v.data, mimeType: "image/jpeg" },
              ]),
            ],
          };
        } catch (e) {
          ctx.step({ id: ctx.callId("read_material"), name: "read_material", status: "error", input: a, summary: code("stepNoFile") });
          return ctx.say({ error: e instanceof Error ? e.message : "讀不到" }, true);
        }
      },
      { annotations: { readOnlyHint: true } },
    ),
    tool(
      "search_materials",
      "在學生的資料夾裡找相關段落（有 embedding 模型時按意思找，否則按關鍵字）。回傳檔名、頁碼和段落。subject 給科目名稱只找那一科。引用時寫出檔名和頁碼。",
      { query: z.string().min(1).max(200), subject: z.string().max(40).optional() },
      async (a) => {
        const subs = await subjectNames(ownerId);
        const sid = a.subject ? [...subs].find(([, n]) => n === a.subject)?.[0] : undefined;
        const r = await searchLibrary(ownerId, a.query, { subjectId: a.subject ? (sid ?? "__none__") : undefined, limit: 6 });
        // kept web pages the answer may lean on: cited under the reply
        for (const h of r.hits) if (h.url) ctx.cite?.(h.url, h.name);
        ctx.step({ id: ctx.callId("search_materials"), name: "search_materials", status: "done", input: a, summary: code("stepSearchMaterials", { query: a.query, count: r.hits.length }) });
        return ctx.say(r.hits.length ? r : "資料夾裡沒有找到相關的內容。");
      },
      { annotations: { readOnlyHint: true } },
    ),
    tool(
      "save_note",
      "把一份筆記或摘要存進學生的科目資料夾（Markdown：標題、條列、LaTeX 公式、表格都可以）。sources 寫用到的資料（檔名、頁碼）。存好後學生在對話和「資料夾 → 筆記」都看得到、能匯出。",
      { title: z.string().min(1).max(120), markdown: z.string().min(1).max(100_000), subject: z.string().max(40).optional(), sources: z.array(SourceRef).max(40).optional() },
      async (a) => {
        const hold = ctx.holdSave?.() ?? (looksCut(a.markdown) ? CUT : null);
        if (hold) return ctx.say({ error: hold }, true);
        const body = traditional(ctx.assemble?.(a.markdown) ?? a.markdown);
        const sid = await subjectIdOf(a.subject);
        const it = await saveDoc(ownerId, { kind: "note", title: traditional(a.title), body, subjectId: sid, sources: a.sources, threadId: ctx.threadId });
        ctx.artifact({ kind: "note", id: it.id, title: it.title, subject: a.subject ?? null });
        ctx.step({ id: ctx.callId("save_note"), name: "save_note", status: "done", input: { title: a.title, subject: a.subject }, summary: code("stepSavedNote", { title: it.title }) });
        return ctx.say({ saved: true, id: it.id, note: "學生在對話裡看得到這份筆記，不用把全文再貼一次。" });
      },
    ),
    tool(
      "save_pack",
      "存一份讀書指南／考前複習包（例如把幾份講義整理成期中複習包）：Markdown，分節寫重點、公式（LaTeX）、比較表、常見錯誤、自我檢查題。sources 寫用到的資料。",
      { title: z.string().min(1).max(120), markdown: z.string().min(1).max(200_000), subject: z.string().max(40).optional(), sources: z.array(SourceRef).max(40).optional() },
      async (a) => {
        const hold = ctx.holdSave?.() ?? (looksCut(a.markdown) ? CUT : null);
        if (hold) return ctx.say({ error: hold }, true);
        const body = traditional(ctx.assemble?.(a.markdown) ?? a.markdown);
        const sid = await subjectIdOf(a.subject);
        const it = await saveDoc(ownerId, { kind: "pack", title: traditional(a.title), body, subjectId: sid, sources: a.sources, threadId: ctx.threadId });
        ctx.artifact({ kind: "pack", id: it.id, title: it.title, subject: a.subject ?? null });
        ctx.step({ id: ctx.callId("save_pack"), name: "save_pack", status: "done", input: { title: a.title, subject: a.subject }, summary: code("stepSavedPack", { title: it.title }) });
        return ctx.say({ saved: true, id: it.id, note: "學生在對話裡看得到、能匯出成 Markdown 或 PDF，不用把全文再貼一次。" });
      },
    ),
    tool(
      "make_quiz",
      "出一份可以互動作答的測驗（會直接出現在對話裡，學生作答後自動改分、附解析，答錯的進錯題本）。題型：single（單選，answer 是選項索引，從 0 開始）、multi（複選，answer 是索引陣列）、truefalse（answer 是 true/false）、short（簡答，answer 是標準答案）。每題都要有 explanation。不要在回覆裡寫出答案。",
      {
        title: z.string().min(1).max(120),
        subject: z.string().max(40).optional(),
        intro: z.string().max(2000).optional(),
        questions: z
          .array(
            z.object({
              type: z.enum(["single", "multi", "truefalse", "short"]),
              prompt: z.string().min(1).max(2000),
              choices: z.array(z.string().max(500)).max(8).optional(),
              answer: z.union([z.number(), z.array(z.number()), z.boolean(), z.string()]),
              explanation: z.string().max(2000),
              source: SourceRef.optional(),
            }),
          )
          .min(1)
          .max(30),
      },
      async (a) => {
        const hold = ctx.holdSave?.();
        if (hold) return ctx.say({ error: hold }, true);
        try {
          const sid = await subjectIdOf(a.subject);
          const it = await saveQuiz(ownerId, {
            title: a.title,
            intro: a.intro,
            subjectId: sid,
            threadId: ctx.threadId,
            questions: a.questions.map((q, i) => ({ id: `q${i + 1}`, ...q })) as QuizQuestion[],
          });
          const n = it.questions?.length ?? 0;
          ctx.artifact({ kind: "quiz", id: it.id, title: it.title, count: n, subject: a.subject ?? null });
          ctx.step({
            id: ctx.callId("make_quiz"),
            name: "make_quiz",
            status: "done",
            input: { title: a.title, subject: a.subject, questions: n },
            summary: code("stepMadeQuiz", { count: n, title: it.title }),
          });
          return ctx.say({ saved: true, id: it.id, questions: n, note: "測驗已經顯示給學生作答。只要簡短介紹，不要寫出題目或答案。" });
        } catch (e) {
          ctx.step({ id: ctx.callId("make_quiz"), name: "make_quiz", status: "error", input: { title: a.title }, summary: code("stepBadQuiz") });
          return ctx.say({ error: e instanceof Error ? e.message : "題目格式不對" }, true);
        }
      },
    ),
    tool(
      "list_study_items",
      "看學生存下的筆記、複習包和測驗（含測驗最高分）。kind：note、pack、quiz；subject 給科目名稱。",
      { kind: z.enum(["note", "pack", "quiz"]).optional(), subject: z.string().max(40).optional() },
      async (a) => {
        const sid = a.subject ? await subjectIdOf(a.subject) : undefined;
        const items = await listItems(ownerId, { kind: a.kind, subjectId: a.subject ? sid : undefined });
        ctx.step({ id: ctx.callId("list_study_items"), name: "list_study_items", status: "done", input: a, summary: code("stepItems", { count: items.length }) });
        return ctx.say(
          items.map((i) => ({
            id: i.id,
            kind: i.kind,
            title: i.title,
            updatedAt: new Date(i.updatedAt).toISOString().slice(0, 10),
            ...(i.kind === "quiz" ? { best: i.best, tries: i.tries } : {}),
          })),
        );
      },
      { annotations: { readOnlyHint: true } },
    ),
    tool(
      "read_study_item",
      "讀一份存下的筆記、複習包或測驗（測驗含答案和學生最近一次的作答）。",
      { id: z.string().min(1) },
      async (a) => {
        const it = await getItem(ownerId, a.id);
        if (!it) return ctx.say({ error: "找不到" }, true);
        const last = it.kind === "quiz" ? await lastAttempt(ownerId, it.id) : null;
        ctx.step({ id: ctx.callId("read_study_item"), name: "read_study_item", status: "done", input: a, summary: it.title });
        return ctx.say({
          kind: it.kind,
          title: it.title,
          markdown: it.body.slice(0, 30_000),
          ...(it.questions ? { questions: it.questions } : {}),
          ...(last ? { lastAttempt: { score: last.score, results: last.results } } : {}),
        });
      },
      { annotations: { readOnlyHint: true } },
    ),
    tool(
      "get_mistakes",
      "看學生的錯題本（還沒連續答對兩次的題目，答錯越多次越前面）。用來出複習題、解釋他常錯的觀念。",
      { subject: z.string().max(40).optional() },
      async (a) => {
        const sid = a.subject ? await subjectIdOf(a.subject) : undefined;
        const ms = await listMistakes(ownerId, { subjectId: a.subject ? sid : undefined, limit: 30 });
        ctx.step({ id: ctx.callId("get_mistakes"), name: "get_mistakes", status: "done", input: a, summary: code("stepMistakes", { count: ms.length }) });
        return ctx.say(
          ms.map((m) => ({
            prompt: m.question.prompt,
            type: m.question.type,
            choices: m.question.choices,
            answer: m.question.answer,
            explanation: m.question.explanation,
            given: m.given,
            times: m.times,
          })),
        );
      },
      { annotations: { readOnlyHint: true } },
    ),
    tool(
      "save_source",
      "把一個網頁存成這一科的資料來源（例如查資料時讀到、值得留下的頁面）：伺服器會讀下網頁內容，之後 search_materials 找得到、資料夾的「來源」看得到。note 寫為什麼留（例如「連鎖律的證明」）。只存真的有用的頁面。",
      { url: z.string().url().max(2000), subject: z.string().max(40).optional(), note: z.string().max(300).optional() },
      async (a) => {
        const id = ctx.callId("save_source");
        try {
          const sid = await subjectIdOf(a.subject);
          const src = await saveSource(ownerId, { url: a.url, subjectId: sid, note: a.note, threadId: ctx.threadId });
          ctx.cite?.(src.url, src.title);
          ctx.step({ id, name: "save_source", status: "done", input: a, summary: `${src.title} · ${src.domain}` });
          return ctx.say({ saved: true, id: src.id, title: src.title, chars: src.chars });
        } catch (e) {
          // the step is what the student sees (their language); the result below is what the model reads
          const { userLang } = await import("@/i18n/server");
          const lang = await userLang(ownerId);
          const shown = e instanceof StudyError ? studyText(lang, e.text) : typeof (e as { key?: unknown })?.key === "string" ? errorText(lang, e) : studyText(lang, code("cantKeep"));
          ctx.step({ id, name: "save_source", status: "error", input: a, summary: shown });
          return ctx.say({ error: e instanceof Error ? e.message : "存不了" }, true);
        }
      },
    ),
    tool(
      "list_sources",
      "看學生存下的網路來源（標題、網址、為什麼留）。subject 給科目名稱只看那一科。",
      { subject: z.string().max(40).optional() },
      async (a) => {
        const sid = a.subject ? await subjectIdOf(a.subject) : undefined;
        const list = await listSources(ownerId, a.subject ? (sid ?? "__none__") : undefined);
        ctx.step({ id: ctx.callId("list_sources"), name: "list_sources", status: "done", input: a, summary: code("stepSources", { count: list.length }) });
        return ctx.say(list.map((x) => ({ id: x.id, title: x.title, url: x.url, note: x.note, savedAt: new Date(x.createdAt).toISOString().slice(0, 10) })));
      },
      { annotations: { readOnlyHint: true } },
    ),
    tool(
      "read_source",
      "讀一個存下的網路來源的內容（存的時候讀下的文字）。引用時附上網址。",
      { id: z.string().min(1) },
      async (a) => {
        const r = await sourceText(ownerId, a.id);
        if (!r) return ctx.say({ error: "找不到" }, true);
        ctx.cite?.(r.url, r.title);
        ctx.step({ id: ctx.callId("read_source"), name: "read_source", status: "done", input: a, summary: r.title });
        return ctx.say(r);
      },
      { annotations: { readOnlyHint: true } },
    ),
  ];
}
