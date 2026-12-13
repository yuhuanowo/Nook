import { randomUUID } from "node:crypto";
import { userLang } from "@/i18n/server";
import { langLine } from "@/lib/agent/prompt";
import type { Artifact, Step } from "@/lib/agent/protocol";
import { studyTools } from "@/lib/agent/study-tools";
import { getFile, subjectNames } from "./library";
import type { Lang } from "@/i18n/lang";
import { code, StudyError, studyText } from "./codes";
import { startJob, type JobCtx } from "./jobs";

/*
 * Long study work in the background (B3): "把這三份講義整理成期中複習包" runs as a job with its
 * own Agent SDK query — it reads each file, writes, saves — while the conversation carries on
 * and the student keeps using Nook. Progress lands in study_jobs (steps the thread and the
 * folder show); when it's done the result is a message in the thread, the live session is told,
 * and the page nudges the student. It runs on the same key as the request that started it.
 */

export type JobKind = "pack" | "note" | "quiz";

export interface StudyJobSpec {
  threadId: string | null;
  kind: JobKind;
  title: string;
  /** what to make, in the student's words plus the companion's plan */
  brief: string;
  fileIds: string[];
  subject?: string | null;
  /** the conversation's model (the worker writes in the same voice); default = the site's */
  model?: string;
  /** the student's language when they asked (for the line the job leaves in the thread) */
  lang?: Lang;
}

const WHAT: Record<JobKind, string> = { pack: "複習包", note: "筆記", quiz: "測驗" }; // i18n: keep (the model reads it)
const KIND: Record<JobKind, string> = { pack: "Pack", note: "Note", quiz: "Quiz" };
const SAVE: Record<JobKind, string> = { pack: "save_pack", note: "save_note", quiz: "make_quiz" };

const WORKER = `你是「窩 Nook」讀書夥伴的背景助手，替學生把他上傳的資料整理成一份成品。你在背景工作，學生不會即時看到你的文字，只會看到你存下的成品。
做法：
1. 用 read_material 逐一把指定的檔案讀完（每個檔案都要讀；長的分段讀，一次 5 頁）。
2. 照要求寫：用語言規則指定的語言、分節、重點條列、公式用 LaTeX（行內 $...$，獨立 $$...$$）、適合時加比較表、常見錯誤、自我檢查題。內容只根據資料，資料沒有的不要編。
3. 用指定的工具存起來（只存一次），sources 列出用到的檔名和頁碼。
存好之後回一句話說明做了什麼就結束。`;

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
  const [{ query, createSdkMcpServer }, { agentDirs, agentEnv }, { defaultModel, TEST_MODEL, testModelOn }, { addCost, recordUsage }] = await Promise.all([
    import("@anthropic-ai/claude-agent-sdk"),
    import("@/lib/agent/env"),
    import("@/lib/agent/models"),
    import("@/lib/agent/usage"),
  ]);
  const read = new Set<string>();
  const writeStep = files.length;
  let artifact: Artifact | null = null;
  const say = (v: unknown, isError = false) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v) }], ...(isError ? { isError } : {}) });
  const onStep = (s: Step) => {
    if (s.name === "read_material" && s.status === "done") {
      const id = String((s.input as { id?: string })?.id ?? "");
      const i = files.findIndex((f) => f.id === id);
      if (i >= 0 && !read.has(id)) {
        read.add(id);
        const inp = s.input as { from?: number; to?: number };
        const from = Math.max(1, inp.from ?? 1);
        const to = Math.min(files[i].pages || Infinity, Math.max(from, inp.to ?? from + 4));
        void ctx.step(i, "done", code("detailRead", { name: files[i].name, from, to }));
      }
      // once everything is read, the writing starts
      if (read.size === files.length) void ctx.step(writeStep, "running");
    } else if (s.name === SAVE[spec.kind] && s.status === "done") {
      void ctx.step(writeStep, "done");
      const inp = s.input as { title?: string; questions?: number };
      void ctx.step(writeStep + 1, "done", code(`detailSaved${KIND[spec.kind]}`, { title: inp.title ?? "", count: inp.questions ?? 0 }));
    }
  };
  const subjectIdOf = async (name?: string) => {
    const n = name ?? spec.subject ?? undefined;
    if (!n) return null;
    return [...(await subjectNames(userId))].find(([, x]) => x === n)?.[0] ?? null;
  };
  const server = createSdkMcpServer({
    name: "nook",
    version: "3.0.0",
    tools: studyTools(userId, { threadId: spec.threadId, callId: (n) => `${n}-${randomUUID().slice(0, 8)}`, step: onStep, say, artifact: (a) => (artifact = a), subjectIdOf }),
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
  const timer = setTimeout(() => abort.abort(), 15 * 60_000);
  const prompt = `${spec.brief}

${langLine(await userLang(userId))}

要整理的檔案（用 read_material 讀，id 如下）：
${files.map((f) => `- ${f.name}（id: ${f.id}，${f.pages} 頁）`).join("\n")}

完成後用 ${SAVE[spec.kind]} 存起來，標題：「${spec.title}」${spec.subject ? `，科目：${spec.subject}` : ""}。`;
  const model = spec.model || defaultModel();
  let total = 0;
  try {
    const q = query({
      prompt,
      options: {
        model,
        systemPrompt: WORKER,
        mcpServers: { nook: server },
        tools: [],
        allowedTools: ["mcp__nook__list_materials", "mcp__nook__read_material", "mcp__nook__search_materials", `mcp__nook__${SAVE[spec.kind]}`],
        settingSources: [],
        persistSession: false,
        maxTurns: 40,
        cwd: agentDirs().cwd,
        // development: the scripted test model answers for the worker too
        env:
          model === TEST_MODEL && testModelOn()
            ? {
                ...agentEnv(),
                ANTHROPIC_BASE_URL: process.env.NOOK_AGENT_TEST_BASE_URL,
                ANTHROPIC_API_KEY: "scripted",
                ANTHROPIC_SMALL_FAST_MODEL: TEST_MODEL,
                ANTHROPIC_DEFAULT_HAIKU_MODEL: TEST_MODEL,
              }
            : agentEnv(),
        abortController: abort,
      },
    });
    for await (const m of q) {
      if (m.type !== "result") continue;
      total = m.total_cost_usd ?? 0;
      for (const [model, v] of Object.entries(m.modelUsage ?? {}))
        await recordUsage({
          kind: "job",
          model,
          inputTokens: (v.inputTokens ?? 0) + (v.cacheReadInputTokens ?? 0) + (v.cacheCreationInputTokens ?? 0),
          outputTokens: v.outputTokens ?? 0,
          costUsd: v.costUSD ?? null,
        });
    }
  } catch (e) {
    // a gateway error in plain words (not "Claude Code returned an error result: API Error: 524 {…}")
    if (ctx.signal.aborted) throw e;
    const { explainFailure } = await import("@/lib/agent/errors");
    const { userLang } = await import("@/i18n/server");
    throw new Error(explainFailure(e, await userLang(userId)).message);
  } finally {
    clearTimeout(timer);
    if (total) await addCost(userId, total).catch(() => {});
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
