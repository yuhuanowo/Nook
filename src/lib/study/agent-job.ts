import { numberSection } from "./headings";
import { randomUUID } from "node:crypto";
import { userLang } from "@/i18n/server";
import { z } from "zod";
import { CUT, looksCut } from "@/lib/agent/cut";
import { runCode } from "@/lib/agent/run-code";
import { HANDOUT, WORKING, langLine } from "@/lib/agent/prompt";
import type { Artifact, Step } from "@/lib/agent/protocol";
import type { ThinkLevel } from "@/lib/agent/think";
import { studyTools } from "@/lib/agent/study-tools";
import { getFile, subjectNames } from "./library";
import type { Lang } from "@/i18n/lang";
import { code, StudyError, studyText } from "./codes";
import { startJob, type JobCtx } from "./jobs";
import { PagesRead } from "./pages-read";
import { logFailure } from "@/lib/log";

/*
 * Long study work in the background (B3): "把這三份講義整理成期中複習包" runs as a job with its
 * own Agent SDK query — it reads each file, writes, saves — while the conversation carries on
 * and the student keeps using Nook. Progress lands in study_jobs (steps the thread and the
 * folder show); when it's done the result is a message in the thread, the live session is told,
 * and the page nudges the student. It runs on the same key as the request that started it.
 */

type JobKind = "pack" | "note" | "quiz";

interface StudyJobSpec {
  threadId: string | null;
  kind: JobKind;
  title: string;
  /** what to make, in the student's words plus the companion's plan */
  brief: string;
  fileIds: string[];
  subject?: string | null;
  /** the conversation's model (the worker writes in the same voice); default = the site's */
  model?: string;
  /** how much it thinks, as in the conversation */
  think?: ThinkLevel;
  /** the student's language when they asked (for the line the job leaves in the thread) */
  lang?: Lang;
}

const WHAT: Record<JobKind, string> = { pack: "複習包", note: "筆記", quiz: "測驗" }; // i18n: keep (the model reads it)
const KIND: Record<JobKind, string> = { pack: "Pack", note: "Note", quiz: "Quiz" };
const SAVE: Record<JobKind, string> = { pack: "save_pack", note: "save_note", quiz: "make_quiz" };

const WORKER = `你是「窩 Nook」讀書夥伴的背景助手，替學生把他上傳的資料整理成一份成品。你在背景工作，學生不會即時看到你的文字，只會看到你存下的成品。
做法：
1. 用 read_material 把指定的檔案每一頁都讀到（長的分段讀，一次 5 頁）。讀完一個主題的頁（大約 5 到 15 頁）就先用 write_section 把那一節交出來，再讀後面；不要全部讀完才開始寫。
   思考只用來決定下一步和檢查數字：不要在思考裡打草稿或先寫一遍內文，內文直接寫進 write_section。後面發現前面要改，同一個 no 再交一次。
2. 照要求寫：用語言規則指定的語言、分節、重點條列、公式用 LaTeX（行內 $...$，獨立 $$...$$）、適合時加比較表、常見錯誤、自我檢查題。內容只根據資料，資料沒有的不要編。圖裡的東西（電路怎麼接、元件數值、曲線）也是內容：用文字或表格寫清楚。每個例題都要寫出題目條件和完整解法，算出來的數字要跟資料對得起來；對不起來就寫明。
3. 用指定的工具存起來（只存一次），sources 列出用到的檔名和頁碼。
存好之後回一句話說明做了什麼就結束。
${HANDOUT.replace("用 run_code 或 bash 驗過", "用 run_code 驗過")
  .replace("把資料每一頁都看過（文字和畫面都會給），再照順序分節寫", "看資料的每一頁（文字和畫面都會給），照順序一段一段讀、一節一節寫")
  .replace(/在對話裡用 Write[^。]*。/, "每一節寫好就用 write_section 交出來，全部交完後再存檔，存檔的 markdown 只寫最後的自我檢查題和資料來源。")}`; // i18n: keep

/** Start one; returns the job id at once. */
export async function startStudyJob(userId: string, spec: StudyJobSpec): Promise<string> {
  // a file still being read (just uploaded) is waited for inside the job
  const files = (await Promise.all(spec.fileIds.slice(0, 12).map((id) => getFile(userId, id)))).filter((f): f is NonNullable<typeof f> => !!f && f.status !== "failed");
  if (!files.length) throw new StudyError(code("noFiles"), "沒有讀得到的檔案（資料夾是空的，或檔案讀取失敗了）");
  const steps = [...files.map((f) => code("stepReadFile", { name: f.name })), code(`stepWrite${KIND[spec.kind]}`), code("stepSave")];
  return startJob(userId, { kind: `study-${spec.kind}`, title: spec.title, threadId: spec.threadId, steps }, (ctx) => run(userId, spec, files, ctx));
}

async function run(userId: string, spec: StudyJobSpec, files: { id: string; name: string; pages: number }[], ctx: JobCtx) {
  files = [...files];
  const [
    { query, createSdkMcpServer, tool },
    { agentDirs, agentEnv },
    { canSee, defaultModel, discover, modelSize, sizeEnv, TEST_MODEL, testModelOn, thinkEnv, thinkOn },
    { addCost, knownCost, recordUsage },
  ] = await Promise.all([import("@anthropic-ai/claude-agent-sdk"), import("@/lib/agent/env"), import("@/lib/agent/models"), import("@/lib/agent/usage")]);
  const pages = new PagesRead();
  const writeStep = files.length;
  let artifact: Artifact | null = null;
  const say = (v: unknown, isError = false) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v) }], ...(isError ? { isError } : {}) });
  // a file is read when its last page is, not at the first few: the step says how far it is until then
  const onRead = (id: string, from: number, to: number) => {
    const i = files.findIndex((f) => f.id === id);
    if (i < 0) return;
    pages.add(id, from, to);
    const all = !pages.missing(id, files[i].pages);
    void ctx.step(i, all ? "done" : "running", code("detailRead", all ? { name: files[i].name, from: 1, to: files[i].pages } : { name: files[i].name, from, to }));
    if (files.every((f) => !pages.missing(f.id, f.pages))) void ctx.step(writeStep, "running");
  };
  // "the whole handout" means every page: nothing is saved while some are unread
  const holdSave = () => {
    const left = files.flatMap((f) => {
      const m = pages.missing(f.id, f.pages);
      return m ? [`「${f.name}」（id: ${f.id}）第 ${m.from}–${m.to} 頁`] : []; // i18n: keep (the model reads it)
    });
    return left.length ? `還沒讀完，先不要存。用 read_material 把這些讀完，再依全部內容寫好存起來：${left.join("、")}` : null; // i18n: keep
  };
  const onStep = (s: Step) => {
    if (s.name === SAVE[spec.kind] && s.status === "done") {
      void ctx.step(writeStep, "done");
      const inp = s.input as { title?: string; questions?: number };
      void ctx.step(writeStep + 1, "done", code(`detailSaved${KIND[spec.kind]}`, { title: inp.title ?? "", count: inp.questions ?? 0 }));
    }
  };
  // a long text comes in sections, so no single answer has to hold all of it
  const sections = new Map<number, string>();
  const assemble = (end: string) =>
    [...sections]
      .sort((a, b) => a[0] - b[0])
      .map(([, t], i) => numberSection(t, i + 1))
      .concat(end.trim())
      .join("\n\n");
  // i18n: keep-block (tool descriptions: the model reads them)
  const own = () => [
    tool(
      "write_section",
      "交出成品的一節（Markdown）。no 是第幾節（從 1 開始）；同一個 no 再交一次就是改寫那一節。全部交完後用存檔工具存起來，會照順序接成一份。",
      { no: z.number().int().min(1).max(99), markdown: z.string().min(1).max(60_000) },
      async (a) => {
        if (looksCut(a.markdown)) return say({ error: CUT }, true);
        sections.set(a.no, a.markdown);
        const chars = [...sections.values()].reduce((n, t) => n + t.length, 0);
        void ctx.step(writeStep, "running", code("detailWriting", { count: sections.size, chars }));
        return say({ ok: true, sections: [...sections.keys()].sort((x, y) => x - y), chars });
      },
    ),
    tool("run_code", "跑一段 JavaScript 來計算和驗算（解聯立方程式、複數、單位換算），console.log 印出結果。最多 5 秒。", { code: z.string().min(1).max(50_000) }, async (a) => {
      const r = await runCode(a.code);
      return say({ ok: r.ok, output: r.output || "（沒有印出東西）", ...(r.error ? { error: r.error } : {}) }, !r.ok);
    }),
  ];
  // i18n: end
  const subjectIdOf = async (name?: string) => {
    const n = name ?? spec.subject ?? undefined;
    if (!n) return null;
    return [...(await subjectNames(userId))].find(([, x]) => x === n)?.[0] ?? null;
  };
  // one for each attempt: a server belongs to one run
  const server = () =>
    createSdkMcpServer({
      name: "nook",
      version: "3.0.0",
      tools: [
        ...own(),
        ...studyTools(userId, {
          threadId: spec.threadId,
          callId: (n) => `${n}-${randomUUID().slice(0, 8)}`,
          step: onStep,
          say,
          artifact: (a) => (artifact = a),
          subjectIdOf,
          onRead,
          holdSave,
          assemble,
          sees: () => canSee(spec.model || defaultModel()),
          context: () => modelSize(spec.model || defaultModel()).context,
        }),
      ],
    });
  await ctx.step(0, "running");
  // uploads still being read: wait for them (up to 10 minutes), then go on with what's readable
  for (let t = 0; t < 300 && !ctx.signal.aborted; t++) {
    const now = await Promise.all(files.map((f) => getFile(userId, f.id)));
    if (now.every((f) => !f || f.status !== "processing")) {
      for (const [i, f] of now.entries()) if (f) files[i] = { ...files[i], pages: f.pages };
      break;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }

  const abort = new AbortController();
  ctx.signal.addEventListener("abort", () => abort.abort());
  // a thick book takes more steps than a handout (five pages a step, fewer when they are dense)
  const total5 = Math.ceil(files.reduce((n, f) => n + f.pages, 0) / 5);
  // (a model on someone's own machine may write for many minutes; the tab doesn't wait for it)
  const timer = setTimeout(() => abort.abort(), Math.min(180, 60 + total5 * 2) * 60_000);
  // a long silence is the model writing, not a job a restart cut off (jobs.ts)
  const beat = setInterval(() => void ctx.alive().catch(() => {}), 60_000);
  const prompt = `${spec.brief}

${langLine(await userLang(userId))}

要整理的檔案（用 read_material 讀，id 如下）：
${files.map((f) => `- ${f.name}（id: ${f.id}，${f.pages} 頁）`).join("\n")}

完成後用 ${SAVE[spec.kind]} 存起來，標題：「${spec.title}」${spec.subject ? `，科目：${spec.subject}` : ""}。`;
  const model = spec.model || defaultModel();
  await discover(); // its real size (sizeEnv) comes from the gateway's list
  const think = await thinkOn(model, spec.think);
  let total = 0;
  const sessionId = randomUUID();
  let begun = false;
  const once = async (say: string) => {
    const q = query({
      prompt: say,
      options: {
        model,
        systemPrompt: WORKER + WORKING,
        mcpServers: { nook: server() },
        tools: [],
        allowedTools: [
          "mcp__nook__list_materials",
          "mcp__nook__read_material",
          "mcp__nook__search_materials",
          "mcp__nook__list_study_items",
          `mcp__nook__${SAVE[spec.kind]}`,
          "mcp__nook__write_section",
          "mcp__nook__run_code",
        ],
        settingSources: [],
        ...(think === "off" ? { thinking: { type: "disabled" as const } } : { thinking: { type: "adaptive" as const }, effort: think }),
        // kept on this disk, so a run the gateway cut off goes on from there
        ...(begun ? { resume: sessionId } : { sessionId }),
        maxTurns: Math.min(200, 40 + total5 * 2),
        cwd: agentDirs().cwd,
        // development: the scripted test model answers for the worker too
        env: {
          ...agentEnv(),
          ...(model === TEST_MODEL && testModelOn()
            ? {
                ANTHROPIC_BASE_URL: process.env.NOOK_AGENT_TEST_BASE_URL,
                ANTHROPIC_API_KEY: "scripted",
                ANTHROPIC_SMALL_FAST_MODEL: TEST_MODEL,
                ANTHROPIC_DEFAULT_HAIKU_MODEL: TEST_MODEL,
              }
            : {}),
          // nobody is waiting at the screen: sit out a model that is away for a while instead of dropping the work
          ...sizeEnv(model),
          ...thinkEnv(model, think === "off"),
          CLAUDE_CODE_MAX_RETRIES: testModelOn() ? "6" : "10",
        },
        abortController: abort,
      },
    });
    for await (const m of q) {
      if (m.type === "user") begun = true; // a tool has answered: there is work to go on from
      if (m.type !== "result") continue;
      total += Object.entries(m.modelUsage ?? {}).reduce((n, [id, v]) => n + (knownCost(id, v.costUSD) ?? 0), 0);
      for (const [model, v] of Object.entries(m.modelUsage ?? {}))
        await recordUsage({
          kind: "job",
          model,
          inputTokens: (v.inputTokens ?? 0) + (v.cacheReadInputTokens ?? 0) + (v.cacheCreationInputTokens ?? 0),
          outputTokens: v.outputTokens ?? 0,
          costUsd: v.costUSD ?? null,
        });
    }
  };
  try {
    let say = prompt;
    for (let tries = 1; !artifact; tries++) {
      try {
        await once(say);
        if (artifact || tries >= 3) break;
        say = begun ? `還沒有用 ${SAVE[spec.kind]} 存檔，成品還不存在。把沒讀的頁讀完，寫好完整內容後存起來。` : prompt; // i18n: keep
      } catch (e) {
        const { plainCode } = await import("@/lib/agent/errors");
        // the gateway or the model went away (a time-out, an overloaded machine): what was read is kept, go on from it
        if (abort.signal.aborted || artifact || plainCode(e) !== "unavailable" || tries >= 6) {
          if (artifact) break;
          throw e;
        }
        logFailure(`a background job on ${model} (going on from there, try ${tries})`)(e);
        await new Promise((ok) => setTimeout(ok, testModelOn() ? 1000 : 20_000 * tries));
        say = begun ? "剛才連線斷了。前面讀過的都還在，從停下的地方接著做完，寫好後存檔。" : prompt; // i18n: keep
      }
    }
  } catch (e) {
    // a gateway error in plain words (not "Claude Code returned an error result: API Error: 524 {…}")
    if (ctx.signal.aborted) throw e;
    logFailure(`a background job on ${model}`, "error")(e);
    const { explainFailure } = await import("@/lib/agent/errors");
    const { userLang } = await import("@/i18n/server");
    throw new Error(explainFailure(e, await userLang(userId)).message);
  } finally {
    clearTimeout(timer);
    clearInterval(beat);
    if (total) await addCost(userId, total).catch(logFailure("recording a job's cost", "error"));
  }
  if (ctx.signal.aborted) throw new StudyError(code("stopped"), "停止了");
  const made = artifact as Artifact | null;
  if (!made) throw new StudyError(code(`noOutput${KIND[spec.kind]}`), `沒有寫出${WHAT[spec.kind]}（模型沒有存檔就結束了）`);
  await finish(userId, spec, made, files.length, model);
  return { artifact: made };
}

/** The result in the thread, and the live session told (so "改一下剛才那份" works). */
async function finish(userId: string, spec: StudyJobSpec, a: Artifact, n: number, model: string) {
  if (!spec.threadId) return;
  const [{ addMessage, ensureThread }, { findSession }] = await Promise.all([import("@/lib/agent/threads"), import("@/lib/agent/session")]);
  const { userLang } = await import("@/i18n/server");
  // what the student reads, in the language they asked in (else their room's); the live session gets the Chinese line
  const shown = studyText(spec.lang ?? (await userLang(userId)), code(`jobDone${KIND[spec.kind]}`, { count: n, title: a.title }));
  const text = `背景工作完成：把 ${n} 份資料整理成${WHAT[spec.kind]}「${a.title}」。`; // i18n: keep
  await ensureThread(userId, spec.threadId);
  await addMessage(userId, spec.threadId, { id: randomUUID(), role: "assistant", text: shown, createdAt: Date.now(), data: { artifacts: [a], state: "complete", model } });
  findSession({ userId, threadId: spec.threadId })?.append(`（${text}id: ${a.id}）`);
}
