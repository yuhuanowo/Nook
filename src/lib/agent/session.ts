import { createHmac, timingSafeEqual } from "node:crypto";
import {
  createSdkMcpServer,
  query,
  tool,
  type CanUseTool,
  type HookCallbackMatcher,
  type HookEvent,
  type PermissionResult,
  type Query,
  type SDKMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { AGENT_LABEL, companionAgents } from "./agents";
import { awaitDecision, callPage, closeRun, openRun } from "./bridge";
import { dayAt, distillStale, distillThread, parseLocalTime, scheduleDistill } from "./distill";
import { agentDirs, agentEnv, pluginDir } from "./env";
import { explainFailure } from "./errors";
import { addFollowup, dueFollowups, forget, openFollowups, readMemory, recall, recentEpisodes, remember } from "./memory";
import { TEST_MODEL, allowedModels, discover, listModels, pickModel, testModelOn } from "./models";
import { PlanInput, getPlan, markProgress, planStatus, savePlan } from "./plans";
import { MEMORY_RULES, PERSONA, SIGNED_OUT, buildContext, nowNote } from "./prompt";
import type { AgentErrorCode, AgentEvent, Artifact, AgentRequest, Approval, AskQuestion, Source, Step, StoredMessage, Todo, TurnStats } from "./protocol";
import { providerWebSearch, searchBackend, searchWeb } from "./search";
import { postgresSessionStore } from "./session-store";
import { addCost, recordUsage, usageDelta } from "./usage";
import { saveThreadTotals, threadTotals, type UsageTotals } from "./threads";
import { creds } from "./creds";
import { PAGE_TOOLS, PAGE_TOOL_NAMES, type PageToolName, type ShareId } from "./tool-specs";
import { listFiles, readPages, searchLibrary, subjectNames } from "@/lib/study/library";
import { getItem, lastAttempt, listItems, listMistakes, saveDoc, saveQuiz } from "@/lib/study/items";
import type { QuizQuestion } from "@/lib/db/schema";

const SourceRef = z.object({ fileId: z.string().max(80).optional(), name: z.string().max(200).optional(), page: z.number().int().min(1).optional() });

/*
 * The companion as a real Claude Agent SDK agent.
 *
 * Each thread is one long-lived SDK session in streaming-input mode: the student's
 * messages are pushed into its input stream, so the SDK keeps its own context across
 * turns (and compacts it when it grows). The session's transcript is mirrored to
 * Postgres (SessionStore), so after a deploy, or from another device, the same
 * session is resumed. Idle sessions are closed and resumed on the next message.
 *
 * Around the loop:
 *   tools       Nook's MCP server (page tools over the bridge, memory, plans, follow-ups),
 *               AskUserQuestion, the task list, WebFetch (+ WebSearch on Claude models), skills, subagents
 *   hooks       SessionStart / UserPromptSubmit add who they are and what "now" is; PreToolUse enforces
 *               policy; PostToolUse records steps, the checklist and sources; PreCompact / Stop / SessionEnd
 *               distil the conversation into memory; Notification reaches the page
 *   permissions canUseTool asks the student before bulk changes, a new plan or reading the web
 */

const IDLE_MS = 15 * 60_000;
const MAX_LIVE = Number(process.env.NOOK_AGENT_MAX_LIVE || 6);
const SESSION_USD = Number(process.env.NOOK_AGENT_SESSION_USD || 3);
const N = "mcp__nook__";

export type PermissionPref = "ask" | "auto" | "plan";

export interface Owner {
  userId: string | null;
  threadId: string;
}

interface Turn {
  runId: string;
  token: string;
  emit: (e: AgentEvent) => void;
  messageId: string;
  model: string;
  share: Set<ShareId>;
  now: AgentRequest["now"];
  steps: Map<string, Step>;
  text: string;
  thinking: string;
  thinkingFrom: number | null;
  thinkingMs?: number;
  ask?: StoredMessage["data"]["ask"];
  approvals: NonNullable<StoredMessage["data"]["approvals"]>;
  todos: Todo[];
  sources: Source[];
  artifacts: Artifact[];
  suggestions: string[];
  stats?: TurnStats;
  totals?: UsageTotals;
  costUsd?: number;
  failed: { message: string; code: AgentErrorCode } | null;
  startedAt: number;
  firstToken: number | null;
  cancelled: boolean;
  lastUuid?: string;
  finish: () => void;
  completed: Promise<void>;
}

class Pushable implements AsyncIterable<SDKUserMessage> {
  private items: SDKUserMessage[] = [];
  private wake: (() => void) | null = null;
  private ended = false;
  push(m: SDKUserMessage) {
    this.items.push(m);
    this.wake?.();
  }
  end() {
    this.ended = true;
    this.wake?.();
  }
  async *[Symbol.asyncIterator]() {
    for (;;) {
      while (this.items.length) yield this.items.shift()!;
      if (this.ended) return;
      await new Promise<void>((r) => (this.wake = r));
      this.wake = null;
    }
  }
}

/* ---------------- guest session handles ---------------- */

const secret = () => process.env.BETTER_AUTH_SECRET || process.env.NOOK_AGENT_SECRET || "nook-dev-secret";
/** A signed-out thread gets its session id signed, so it can resume it later and nobody else's. */
export const signSession = (sessionId: string) => `${sessionId}.${createHmac("sha256", secret()).update(sessionId).digest("base64url").slice(0, 22)}`;
export function verifySession(handle: string | undefined): string | null {
  if (!handle) return null;
  const [id, mac] = handle.split(".");
  if (!id || !mac) return null;
  const want = signSession(id).split(".")[1];
  return want.length === mac.length && timingSafeEqual(Buffer.from(want), Buffer.from(mac)) ? id : null;
}

/* ---------------- the live session ---------------- */

const g = globalThis as { __nookLive?: Map<string, LiveSession> };
const live: Map<string, LiveSession> = (g.__nookLive ??= new Map());
const keyOf = (o: Owner) => `${o.userId ?? "guest"}:${o.threadId}`;

export class LiveSession {
  /** whose key this session runs on (a switch between Nook's and the student's own starts a new process) */
  readonly credsId = creds().id;
  readonly key: string;
  readonly owner: Owner;
  sessionId: string;
  model: string;
  deep = false;
  permission: PermissionPref;
  private q: Query;
  private input = new Pushable();
  private turn: Turn | null = null;
  /** results of transcript-only appends (a nudge), which are not turns */
  private silent = 0;
  private alwaysAllow = new Set<string>();
  /** tool_use ids per tool name, in call order (PreToolUse), so a page result lands on its step */
  private calls = new Map<string, string[]>();
  lastUsed = Date.now();
  closed = false;
  /** the provider runs web_search for the session's starting model (the SDK's WebSearch tool is on) */
  readonly providerSearch: boolean;

  constructor(
    owner: Owner,
    opts: { sessionId: string; resume: boolean; model: string; permission: PermissionPref; share: Set<ShareId>; history?: { role: string; text: string }[]; providerSearch: boolean },
  ) {
    this.owner = owner;
    this.key = keyOf(owner);
    this.sessionId = opts.sessionId;
    this.model = opts.model;
    this.permission = opts.permission;
    // search: the provider's own web_search when it has one, else Nook's search_web (when a backend is set)
    this.providerSearch = opts.providerSearch;
    const webSearch = opts.providerSearch;
    const signedIn = !!owner.userId;
    const fallback = process.env.NOOK_AGENT_FALLBACK_MODEL || allowedModels().find((m) => m !== opts.model);
    const dirs = agentDirs();

    this.q = query({
      prompt: this.input,
      options: {
        model: opts.model,
        ...(fallback ? { fallbackModel: fallback } : {}),
        ...(opts.resume ? { resume: opts.sessionId } : { sessionId: opts.sessionId }),
        systemPrompt: PERSONA + (signedIn ? MEMORY_RULES : SIGNED_OUT),
        cwd: dirs.cwd,
        env:
          opts.model === TEST_MODEL && testModelOn()
            ? {
                ...agentEnv(),
                ANTHROPIC_BASE_URL: process.env.NOOK_AGENT_TEST_BASE_URL,
                ANTHROPIC_API_KEY: "scripted",
                ANTHROPIC_SMALL_FAST_MODEL: TEST_MODEL,
                ANTHROPIC_DEFAULT_HAIKU_MODEL: TEST_MODEL,
              }
            : agentEnv(),
        settingSources: [],
        sessionStore: process.env.DATABASE_URL ? postgresSessionStore() : undefined,
        tools: ["AskUserQuestion", "TaskCreate", "TaskUpdate", "TaskList", "Agent", "Skill", "WebFetch", ...(webSearch ? ["WebSearch"] : [])],
        allowedTools: [
          "TaskCreate",
          "TaskUpdate",
          "TaskList",
          "Agent",
          "Skill",
          ...PAGE_TOOL_NAMES.filter((n) => "reads" in PAGE_TOOLS[n]).map((n) => N + n),
          `${N}recall`,
          `${N}get_plan`,
          `${N}list_materials`,
          `${N}read_material`,
          `${N}search_materials`,
        ],
        mcpServers: { nook: this.server() },
        agents: companionAgents({ signedIn, web: true, search: webSearch ? "WebSearch" : searchBackend() ? `${N}search_web` : null }),
        plugins: [{ type: "local", path: pluginDir() }],
        skills: ["nook:plan", "nook:split", "nook:quiz", "nook:explain", "nook:review"],
        hooks: this.hooks(),
        canUseTool: this.canUseTool,
        permissionMode: opts.permission === "plan" ? "plan" : "default",
        planModeInstructions: "只給建議、不動手：可以查資料和排想法，但不要改學生的任務、計時器或畫面。把建議寫清楚，讓他自己決定要不要做。",
        thinking: { type: "disabled" },
        includePartialMessages: true,
        promptSuggestions: true,
        agentProgressSummaries: true,
        maxBudgetUsd: SESSION_USD,
        maxTurns: 24,
        title: undefined,
      },
    });
    void this.pump();
    // a session the browser kept but the server lost: give the model what was said so far
    if (!opts.resume && opts.history?.length) {
      const text = opts.history.map((m) => `${m.role === "user" ? "學生" : "你"}：${m.text}`).join("\n");
      this.append(`（之前在這個對話裡說過的話）\n${text}`);
    }
    void this.q.setPermissionMode(opts.permission === "plan" ? "plan" : "default").catch(() => {});
  }

  /* -------- MCP server: page tools over the bridge + server tools -------- */

  private server() {
    const t = () => this.turn;
    const callId = (name: string) => this.calls.get(N + name)?.shift() ?? `${name}-${crypto.randomUUID().slice(0, 8)}`;
    const step = (s: Step) => this.stepOut(s);
    const say = (v: unknown, isError = false) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v) }], ...(isError ? { isError } : {}) });
    const ownerId = this.owner.userId;

    const page = PAGE_TOOL_NAMES.map((name: PageToolName) =>
      tool(
        name,
        PAGE_TOOLS[name].description,
        PAGE_TOOLS[name].input,
        async (input) => {
          const turn = t();
          const id = callId(name);
          if (!turn) return say({ error: "現在沒有連著學生的頁面，沒有執行。" }, true);
          const reads = (PAGE_TOOLS[name] as { reads?: ShareId }).reads;
          if (reads && !turn.share.has(reads)) {
            step({ id, name, status: "error", input, summary: "學生沒有讓你看這個" });
            return say({ error: `學生這次沒有分享「${reads}」。請他在「看得到」裡打開。` }, true);
          }
          const r = await callPage(turn.runId, id, name, input);
          step({ id, name, status: r.ok ? "done" : "error", input, summary: r.ok ? r.summary : r.error, undo: r.ok ? r.undo : undefined });
          return say(r.ok ? (r.result ?? { ok: true }) : { error: r.error }, !r.ok);
        },
        { annotations: { readOnlyHint: "reads" in PAGE_TOOLS[name] } },
      ),
    );
    const today = () => dayAt(Date.now(), t()?.now.tz ?? 480);
    const search = searchBackend()
      ? [
          tool(
            "search_web",
            "上網搜尋（回傳標題、網址、摘要）。回答時列出用到的網址。",
            { query: z.string().min(1).max(200) },
            async (a) => {
              const id = callId("search_web");
              try {
                const hits = await searchWeb(a.query);
                for (const h of hits) this.addSource(h.url, h.title);
                step({ id, name: "search_web", status: "done", input: a, summary: `${a.query} · ${hits.length} 筆` });
                return say(hits);
              } catch (e) {
                step({ id, name: "search_web", status: "error", input: a, summary: "搜尋失敗" });
                return say({ error: e instanceof Error ? e.message : "搜尋失敗" }, true);
              }
            },
            { annotations: { readOnlyHint: true, openWorldHint: true } },
          ),
        ]
      : [];
    const subjectIdOf = async (name?: string) => {
      if (!name || !ownerId) return null;
      const subs = await subjectNames(ownerId);
      return [...subs].find(([, n]) => n === name)?.[0] ?? null;
    };
    const serverTools = ownerId
      ? [
          tool(
            "remember",
            "記住關於學生的一件事（之後每次對話都看得到）。kind：fact（事實）、preference（偏好）、goal（目標）。",
            { key: z.string().min(1).max(40), value: z.string().min(1).max(300), kind: z.enum(["fact", "preference", "goal"]).optional() },
            async (a) => {
              const ok = await remember(ownerId, a.key, a.value, a.kind ?? "fact");
              step({ id: callId("remember"), name: "remember", status: ok ? "done" : "error", input: a, summary: ok ? `記下「${a.key}」` : "記憶已滿" });
              return say(ok ? "記下了。" : "記憶已滿，請先 forget 不再需要的。", !ok);
            },
          ),
          tool("forget", "忘掉一件之前記下的事（key 要跟 <profile> 裡的一樣）。", { key: z.string().min(1).max(40) }, async (a) => {
            await forget(ownerId, a.key);
            step({ id: callId("forget"), name: "forget", status: "done", input: a, summary: `忘掉「${a.key}」` });
            return say("忘掉了。");
          }),
          tool(
            "recall",
            "搜尋以前的對話摘要和記下的事。",
            { query: z.string().min(1).max(100) },
            async (a) => {
              const r = await recall(ownerId, a.query);
              step({ id: callId("recall"), name: "recall", status: "done", input: a, summary: `找到 ${r.episodes.length + r.facts.length} 筆` });
              return say(r);
            },
            { annotations: { readOnlyHint: true } },
          ),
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
              step({ id: callId("list_materials"), name: "list_materials", status: "done", input: a, summary: `${a.subject ?? "全部"} · ${files.length} 個檔案` });
              return say(files.length ? files : "資料夾是空的。請學生在「資料」面板上傳講義、投影片或筆記照片。");
            },
            { annotations: { readOnlyHint: true } },
          ),
          tool(
            "read_material",
            "讀一個檔案的內容（Markdown，按頁）。from/to 是頁碼（含），一次最多約 12000 字；more=true 表示後面還有。引用時寫出檔名和頁碼。",
            { id: z.string().min(1), from: z.number().int().min(1).optional(), to: z.number().int().min(1).optional() },
            async (a) => {
              try {
                const from = a.from ?? 1;
                const r = await readPages(ownerId, a.id, from, Math.max(from, a.to ?? from + 4));
                step({ id: callId("read_material"), name: "read_material", status: "done", input: a, summary: `${r.file.name} · 第 ${r.from}–${r.to} 頁` });
                return say(r);
              } catch (e) {
                step({ id: callId("read_material"), name: "read_material", status: "error", input: a, summary: "找不到檔案" });
                return say({ error: e instanceof Error ? e.message : "讀不到" }, true);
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
              step({ id: callId("search_materials"), name: "search_materials", status: "done", input: a, summary: `${a.query} · ${r.hits.length} 段` });
              return say(r.hits.length ? r : "資料夾裡沒有找到相關的內容。");
            },
            { annotations: { readOnlyHint: true } },
          ),
          tool(
            "save_note",
            "把一份筆記或摘要存進學生的科目資料夾（Markdown：標題、條列、LaTeX 公式、表格都可以）。sources 寫用到的資料（檔名、頁碼）。存好後學生在對話和「資料夾 → 筆記」都看得到、能匯出。",
            { title: z.string().min(1).max(120), markdown: z.string().min(1).max(100_000), subject: z.string().max(40).optional(), sources: z.array(SourceRef).max(40).optional() },
            async (a) => {
              const sid = await subjectIdOf(a.subject);
              const it = await saveDoc(ownerId, { kind: "note", title: a.title, body: a.markdown, subjectId: sid, sources: a.sources, threadId: this.owner.threadId });
              this.addArtifact({ kind: "note", id: it.id, title: it.title, subject: a.subject ?? null });
              step({ id: callId("save_note"), name: "save_note", status: "done", input: { title: a.title, subject: a.subject }, summary: `存了筆記「${it.title}」` });
              return say({ saved: true, id: it.id, note: "學生在對話裡看得到這份筆記，不用把全文再貼一次。" });
            },
          ),
          tool(
            "save_pack",
            "存一份讀書指南／考前複習包（例如把幾份講義整理成期中複習包）：Markdown，分節寫重點、公式（LaTeX）、比較表、常見錯誤、自我檢查題。sources 寫用到的資料。",
            { title: z.string().min(1).max(120), markdown: z.string().min(1).max(200_000), subject: z.string().max(40).optional(), sources: z.array(SourceRef).max(40).optional() },
            async (a) => {
              const sid = await subjectIdOf(a.subject);
              const it = await saveDoc(ownerId, { kind: "pack", title: a.title, body: a.markdown, subjectId: sid, sources: a.sources, threadId: this.owner.threadId });
              this.addArtifact({ kind: "pack", id: it.id, title: it.title, subject: a.subject ?? null });
              step({ id: callId("save_pack"), name: "save_pack", status: "done", input: { title: a.title, subject: a.subject }, summary: `存了複習包「${it.title}」` });
              return say({ saved: true, id: it.id, note: "學生在對話裡看得到、能匯出成 Markdown 或 PDF，不用把全文再貼一次。" });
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
              try {
                const sid = await subjectIdOf(a.subject);
                const it = await saveQuiz(ownerId, {
                  title: a.title,
                  intro: a.intro,
                  subjectId: sid,
                  threadId: this.owner.threadId,
                  questions: a.questions.map((q, i) => ({ id: `q${i + 1}`, ...q })) as QuizQuestion[],
                });
                const n = it.questions?.length ?? 0;
                this.addArtifact({ kind: "quiz", id: it.id, title: it.title, count: n, subject: a.subject ?? null });
                step({ id: callId("make_quiz"), name: "make_quiz", status: "done", input: { title: a.title, subject: a.subject, questions: n }, summary: `出了 ${n} 題「${it.title}」` });
                return say({ saved: true, id: it.id, questions: n, note: "測驗已經顯示給學生作答。只要簡短介紹，不要寫出題目或答案。" });
              } catch (e) {
                step({ id: callId("make_quiz"), name: "make_quiz", status: "error", input: { title: a.title }, summary: "題目格式不對" });
                return say({ error: e instanceof Error ? e.message : "題目格式不對" }, true);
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
              step({ id: callId("list_study_items"), name: "list_study_items", status: "done", input: a, summary: `${items.length} 份` });
              return say(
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
              if (!it) return say({ error: "找不到" }, true);
              const last = it.kind === "quiz" ? await lastAttempt(ownerId, it.id) : null;
              step({ id: callId("read_study_item"), name: "read_study_item", status: "done", input: a, summary: it.title });
              return say({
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
              step({ id: callId("get_mistakes"), name: "get_mistakes", status: "done", input: a, summary: `${ms.length} 題` });
              return say(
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
            "get_plan",
            "看目前的讀書計畫和進度（今天要做的、之前落後的）。",
            {},
            async () => {
              const p = await getPlan(ownerId);
              step({ id: callId("get_plan"), name: "get_plan", status: "done", input: {}, summary: p ? `計畫：${p.goal}` : "還沒有計畫" });
              return say(p ? planStatus(p, today()) : { plan: null });
            },
            { annotations: { readOnlyHint: true } },
          ),
          tool("save_plan", "建立或改寫讀書計畫（取代舊的，保留已完成的進度）。days 是每天每科要讀幾分鐘。", PlanInput.shape, async (a) => {
            const parsed = PlanInput.safeParse(a);
            if (!parsed.success) return say(`計畫格式不對：${parsed.error.issues[0]?.message ?? ""}`, true);
            const old = await getPlan(ownerId);
            await savePlan(ownerId, parsed.data);
            const total = parsed.data.days.reduce((n, d) => n + d.items.reduce((m, it) => m + it.minutes, 0), 0);
            step({ id: callId("save_plan"), name: "save_plan", status: "done", input: a, summary: `${parsed.data.goal} · ${parsed.data.days.length} 天 · ${Math.round(total / 60)} 小時` });
            return say({ saved: true, status: planStatus({ ...parsed.data, progress: old?.progress ?? {}, createdAt: 0, updatedAt: 0 }, today()) });
          }),
          tool(
            "mark_plan_progress",
            "記錄計畫的進度：某天某科讀了幾分鐘（專注紀錄已經算過的不要重複記）。",
            { day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), subject: z.string().min(1).max(40), minutes: z.number().int().min(1).max(600) },
            async (a) => {
              const p = await markProgress(ownerId, a.day, a.subject, a.minutes);
              step({ id: callId("mark_plan_progress"), name: "mark_plan_progress", status: p ? "done" : "error", input: a, summary: p ? `${a.subject} +${a.minutes} 分` : "還沒有計畫" });
              return say(p ? planStatus(p, today()) : "還沒有計畫，先用 save_plan。", !p);
            },
          ),
          tool(
            "set_followup",
            "記下之後要回頭找學生的事。at 是 'YYYY-MM-DD HH:MM'（他的時間）；不給就是下次適合的時候（例如下一段專注結束）。",
            { why: z.string().min(1).max(200), at: z.string().max(20).optional() },
            async (a) => {
              const at = parseLocalTime(a.at, t()?.now.tz ?? 480);
              await addFollowup(ownerId, { threadId: this.owner.threadId, at, why: a.why });
              step({ id: callId("set_followup"), name: "set_followup", status: "done", input: a, summary: at ? `${a.at} 回頭問` : "下次回頭問" });
              return say("記下了，時間到你會被提醒。");
            },
          ),
        ]
      : [];
    return createSdkMcpServer({ name: "nook", version: "3.0.0", tools: [...page, ...search, ...serverTools] });
  }

  /* -------- hooks -------- */

  private hooks(): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
    const uid = this.owner.userId;
    const h = (fn: (input: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>): HookCallbackMatcher[] => [
      { hooks: [async (input) => (await fn(input as unknown as Record<string, unknown>)) as never] },
    ];
    return {
      // who the student is: profile, recent episodes, the plan, open follow-ups
      SessionStart: h(async () => {
        if (!uid) return {};
        const [profile, episodes, plan, followups] = await Promise.all([readMemory(uid), recentEpisodes(uid, 3), getPlan(uid), openFollowups(uid)]);
        const ctx = buildContext({ profile, episodes, plan: plan ? planStatus(plan, dayAt(Date.now(), this.turn?.now.tz ?? 480)) : null, followups });
        return { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: ctx } };
      }),
      // each message: what "now" is, what they share, follow-ups that came due
      UserPromptSubmit: h(async () => {
        const turn = this.turn;
        if (!turn) return {};
        const due = uid ? await dueFollowups(uid).catch(() => []) : [];
        return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: nowNote(turn.now, [...turn.share], due) } };
      }),
      PreToolUse: h(async (i) => {
        const name = String(i.tool_name);
        const id = String(i.tool_use_id);
        if (name.startsWith(N)) this.calls.set(name, [...(this.calls.get(name) ?? []), id]);
        // the provider's search belongs to the starting model; after a switch it may not exist
        if (name === "WebSearch" && !(await providerWebSearch(this.model)))
          return {
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "deny",
              permissionDecisionReason: searchBackend() ? "這個模型不能用內建搜尋，改用 search_web。" : "這個模型不能上網搜尋。",
            },
          };
        // policy: only Nook's own subagents; no nested delegation
        if (name === "Agent" || name === "Task") {
          const type = (i.tool_input as { subagent_type?: string })?.subagent_type;
          const allowed = Object.keys(companionAgents({ signedIn: !!uid, web: true }));
          if (!type || !allowed.includes(type))
            return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `只能交給這些助手：${allowed.join("、")}（subagent_type 必填）。` } };
          if (i.agent_id) return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "助手不能再找別的助手。" } };
          // a helper's answer belongs in this turn: run it in the foreground (the SDK defaults to background)
          return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...(i.tool_input as object), run_in_background: false } } };
        }
        return {};
      }),
      PostToolUse: h(async (i) => {
        this.afterTool(String(i.tool_name), String(i.tool_use_id), i.tool_input, i.tool_response, i.agent_id ? String(i.agent_id) : undefined, false);
        return {};
      }),
      PostToolUseFailure: h(async (i) => {
        this.afterTool(String(i.tool_name), String(i.tool_use_id), i.tool_input, i.error ?? "失敗", i.agent_id ? String(i.agent_id) : undefined, true);
        return {};
      }),
      SubagentStart: h(async (i) => {
        const turn = this.turn;
        if (turn) turn.emit({ type: "notice", text: `交給${AGENT_LABEL[String(i.agent_type)] ?? i.agent_type}` });
        return {};
      }),
      // the SDK is about to compact a long thread: write what it was about into memory first
      PreCompact: h(async () => {
        if (uid) await Promise.race([distillThread(uid, this.owner.threadId, this.turn?.now.tz ?? 480), new Promise((r) => setTimeout(r, 40_000))]).catch(() => {});
        return {};
      }),
      Stop: h(async () => {
        if (uid) scheduleDistill(uid, this.owner.threadId, this.turn?.now.tz ?? 480);
        return {};
      }),
      SessionEnd: h(async () => {
        if (uid) distillStale(uid, this.turn?.now.tz ?? 480);
        return {};
      }),
      Notification: h(async (i) => {
        this.turn?.emit({ type: "notice", text: String(i.message ?? "") });
        return {};
      }),
    };
  }

  /* -------- permissions: the student's OK for actions with a big effect -------- */

  private canUseTool: CanUseTool = async (toolName, input, opts): Promise<PermissionResult> => {
    const turn = this.turn;
    const allow = (updated = input): PermissionResult => ({ behavior: "allow", updatedInput: updated, toolUseID: opts.toolUseID });
    if (toolName === "AskUserQuestion") {
      if (!turn) return { behavior: "deny", message: "學生不在。", toolUseID: opts.toolUseID };
      const questions = (input.questions as AskQuestion[]) ?? [];
      turn.ask = { id: opts.toolUseID, questions };
      turn.emit({ type: "ask", id: opts.toolUseID, questions });
      const d = await awaitDecision(turn.runId, opts.toolUseID);
      if (d.kind === "answer") {
        turn.ask = { ...turn.ask, answers: d.answers };
        return allow({ ...input, answers: d.answers });
      }
      turn.ask = { ...turn.ask, dismissed: true };
      return { behavior: "deny", message: d.kind === "deny" && d.reason ? d.reason : "學生沒有回答這題，照你的判斷繼續或換個問法。", toolUseID: opts.toolUseID };
    }
    const need = this.needsOk(toolName, input);
    if (!need || this.alwaysAllow.has(toolName)) return allow();
    if (!turn) return { behavior: "deny", message: "學生不在，不能確認。", toolUseID: opts.toolUseID };
    const approval: Approval = { id: opts.toolUseID, tool: toolName.replace(N, ""), title: need.title, detail: need.detail, canAlways: !opts.suppressAlwaysAllowRule };
    turn.approvals.push(approval);
    turn.emit({ type: "approval", approval });
    const d = await awaitDecision(turn.runId, opts.toolUseID);
    const at = turn.approvals.findIndex((a) => a.id === approval.id);
    if (d.kind === "approve") {
      turn.approvals[at] = { ...approval, decision: d.scope };
      if (d.scope === "always") {
        this.alwaysAllow.add(toolName);
        return { ...allow(), updatedPermissions: opts.suggestions, decisionClassification: "user_permanent" } as PermissionResult;
      }
      return { ...allow(), decisionClassification: "user_temporary" } as PermissionResult;
    }
    turn.approvals[at] = { ...approval, decision: "deny" };
    return {
      behavior: "deny",
      message: `學生不同意：${d.kind === "deny" && d.reason ? d.reason : "先不要做這件事"}。問他想怎麼改。`,
      toolUseID: opts.toolUseID,
      decisionClassification: "user_reject",
    };
  };

  /** What needs the student's OK, by the current setting (放手做 still asks before reading the web). */
  needsOk(toolName: string, input: Record<string, unknown>): { title: string; detail?: string } | null {
    if (toolName === "WebFetch") return { title: "讀一個網頁", detail: String(input.url ?? "") };
    if (toolName === "WebSearch" || toolName === `${N}search_web`) return { title: "上網搜尋", detail: String(input.query ?? "") };
    if (this.permission === "auto") return null;
    const name = toolName.replace(N, "");
    if (name === "reschedule" && Array.isArray(input.ids) && input.ids.length >= 3) return { title: `把 ${input.ids.length} 項任務移到${input.day ?? "待辦"}` };
    if (name === "add_tasks" && Array.isArray(input.tasks) && input.tasks.length >= 6)
      return { title: `一次加 ${input.tasks.length} 項任務`, detail: (input.tasks as { title: string }[]).map((t) => t.title).join("、") };
    if (name === "save_plan") return { title: `${this.hasPlanHint ? "改寫" : "建立"}讀書計畫：${String(input.goal ?? "")}`, detail: `到 ${String(input.until ?? "")}` };
    if (name === "set_scene") return null;
    return null;
  }
  hasPlanHint = false;

  /* -------- the stream -------- */

  private stepOut(s: Step) {
    const turn = this.turn;
    if (!turn) return;
    const merged = { ...turn.steps.get(s.id), ...s } as Step;
    turn.steps.set(s.id, merged);
    turn.emit({ type: "step", step: merged });
  }

  /** Built-in tools: the checklist, sources, skills, subagent runs. */
  private afterTool(name: string, id: string, input: unknown, response: unknown, agentId: string | undefined, failed: boolean) {
    const turn = this.turn;
    if (!turn) return;
    if (name.startsWith(N)) return; // the handler reported it with the page's real result
    const inp = (input ?? {}) as Record<string, unknown>;
    if (name === "TaskCreate" || name === "TaskUpdate") {
      const r = response as { task?: { id: string; subject: string }; taskId?: string } | undefined;
      if (name === "TaskCreate" && r?.task) turn.todos.push({ id: String(r.task.id), subject: r.task.subject, status: "pending", activeForm: inp.activeForm as string | undefined });
      if (name === "TaskUpdate") {
        const tid = String(inp.taskId ?? r?.taskId ?? "");
        turn.todos = turn.todos.map((t) => (t.id === tid ? { ...t, ...(inp.status ? { status: inp.status as Todo["status"] } : {}), ...(inp.subject ? { subject: String(inp.subject) } : {}) } : t));
      }
      turn.emit({ type: "todos", todos: turn.todos });
      return;
    }
    if (name === "WebFetch" && !failed) {
      const url = String(inp.url ?? (response as { url?: string })?.url ?? "");
      this.addSource(url);
    }
    if (name === "WebSearch" && !failed) {
      const results = (response as { results?: ({ content?: { title: string; url: string }[] } | string)[] })?.results ?? [];
      for (const r of results) if (typeof r === "object") for (const c of r.content ?? []) this.addSource(c.url, c.title);
    }
    const summary =
      name === "Skill"
        ? `/${String(inp.skill ?? inp.command ?? "")}`
        : name === "Agent" || name === "Task"
          ? String(inp.description ?? "")
          : name === "WebFetch"
            ? String(inp.url ?? "")
            : name === "WebSearch"
              ? String(inp.query ?? "")
              : undefined;
    const prev = turn.steps.get(id);
    this.stepOut({
      id,
      name: name === "Task" ? "Agent" : name,
      kind: name === "Skill" ? "skill" : name === "Agent" || name === "Task" ? "subagent" : "tool",
      status: failed ? "error" : "done",
      input,
      summary: failed ? String(typeof response === "string" ? response : "失敗").slice(0, 120) : (prev?.summary ?? summary),
      ...(agentId && !prev?.parent ? {} : {}),
    });
  }

  private addArtifact(a: Artifact) {
    const turn = this.turn;
    if (!turn) return;
    turn.artifacts = [...turn.artifacts.filter((x) => x.id !== a.id), a];
    turn.emit({ type: "artifact", artifact: a });
  }

  private addSource(url: string, title?: string) {
    const turn = this.turn;
    if (!turn || !/^https?:\/\//.test(url) || turn.sources.some((s) => s.href === url)) return;
    let domain = "";
    try {
      domain = new URL(url).hostname.replace(/^www\./, "");
    } catch {}
    turn.sources.push({ id: `s${turn.sources.length + 1}`, name: title || domain || url, href: url, domain });
    turn.emit({ type: "sources", sources: turn.sources });
  }

  private async pump() {
    try {
      for await (const m of this.q) this.dispatch(m);
    } catch (e) {
      const turn = this.turn;
      if (turn && !turn.cancelled) {
        console.error("[agent] session", e instanceof Error ? e.message : e);
        turn.failed ??= explainFailure(e);
        turn.finish();
      }
    } finally {
      this.closed = true;
      if (live.get(this.key) === this) live.delete(this.key);
      this.turn?.finish();
    }
  }

  private dispatch(m: SDKMessage) {
    const turn = this.turn;
    if (m.type === "system" && m.subtype === "init") {
      this.sessionId = m.session_id;
      return;
    }
    if ((m as { type: string }).type === "prompt_suggestion") {
      const text = (m as unknown as { suggestion: string }).suggestion;
      this.lastSuggestion?.(text);
      return;
    }
    if (!turn) {
      if (m.type === "result" && this.silent > 0) this.silent--;
      return;
    }
    switch (m.type) {
      case "stream_event": {
        if (m.parent_tool_use_id) return; // subagents speak through their parent's step
        const ev = m.event;
        if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") {
          this.stopThinking(turn);
          const name = ev.content_block.name;
          // questions and the checklist have their own UI, not steps
          if (name === "AskUserQuestion" || name === "TaskCreate" || name === "TaskUpdate" || name === "TaskList") return;
          const short = name.replace(N, "");
          this.stepOut({
            id: ev.content_block.id,
            name: short === "Task" ? "Agent" : short,
            kind: name === "Agent" || name === "Task" ? "subagent" : name === "Skill" ? "skill" : "tool",
            status: "running",
          });
        } else if (ev.type === "content_block_delta") {
          if (ev.delta.type === "text_delta") {
            turn.firstToken ??= Date.now() - turn.startedAt;
            this.stopThinking(turn);
            turn.text += ev.delta.text;
            turn.emit({ type: "text", delta: ev.delta.text });
          } else if (ev.delta.type === "thinking_delta") {
            turn.firstToken ??= Date.now() - turn.startedAt;
            turn.thinkingFrom ??= Date.now();
            turn.thinking += ev.delta.thinking;
            turn.emit({ type: "thinking", delta: ev.delta.thinking });
          }
        }
        return;
      }
      case "assistant": {
        if (!m.parent_tool_use_id) turn.lastUuid = m.uuid;
        for (const b of m.message.content) {
          if (b.type !== "tool_use") continue;
          const short = b.name.replace(N, "");
          if (m.parent_tool_use_id) {
            // a tool a subagent used: nested under its run
            this.stepOut({ id: b.id, name: short, kind: "tool", parent: m.parent_tool_use_id, status: "running", input: b.input });
          } else if (turn.steps.has(b.id)) {
            const s = turn.steps.get(b.id)!;
            this.stepOut({
              ...s,
              input: b.input,
              ...(s.kind === "subagent"
                ? { summary: `${AGENT_LABEL[(b.input as { subagent_type?: string }).subagent_type ?? ""] ?? ""} · ${(b.input as { description?: string }).description ?? ""}` }
                : {}),
            });
          }
        }
        return;
      }
      case "user": {
        // tool results inside a subagent close its nested steps
        const content = m.message.content;
        if (m.parent_tool_use_id && Array.isArray(content))
          for (const b of content)
            if (typeof b === "object" && b && "type" in b && b.type === "tool_result" && turn.steps.has(b.tool_use_id))
              this.stepOut({ ...turn.steps.get(b.tool_use_id)!, status: b.is_error ? "error" : "done" });
        return;
      }
      case "system": {
        if (m.subtype === "api_retry") {
          turn.emit({ type: "retry", attempt: m.attempt, max: m.max_retries });
          if (m.attempt >= 3 && !turn.text) {
            turn.failed = explainFailure(`${m.error_status ?? "network"}`);
            void this.interrupt();
          }
        } else if (m.subtype === "task_progress") {
          const p = m as unknown as { tool_use_id?: string; summary?: string; description: string };
          if (p.tool_use_id && turn.steps.has(p.tool_use_id)) this.stepOut({ ...turn.steps.get(p.tool_use_id)!, summary: p.summary || p.description });
        } else if (m.subtype === "compact_boundary") {
          turn.emit({ type: "notice", text: "對話很長，夥伴整理了前面的內容（記到記憶裡）" });
        }
        return;
      }
      case "result": {
        if (this.silent > 0 && !turn.text && turn.steps.size === 0 && Date.now() - turn.startedAt < 50) {
          this.silent--;
          return;
        }
        turn.stats = { inputTokens: m.usage.input_tokens ?? 0, outputTokens: m.usage.output_tokens ?? 0, latencyMs: Date.now() - turn.startedAt, firstTokenMs: turn.firstToken };
        // cost and per-model usage are running totals for the whole session: this turn's share is worked out after it ends
        turn.totals = {
          cost: m.total_cost_usd ?? 0,
          models: Object.fromEntries(
            Object.entries(m.modelUsage ?? {}).map(([k, v]) => [
              k,
              { in: (v.inputTokens ?? 0) + (v.cacheReadInputTokens ?? 0) + (v.cacheCreationInputTokens ?? 0), out: v.outputTokens ?? 0, cost: v.costUSD ?? 0 },
            ]),
          ),
        };
        if (m.subtype === "error_max_turns") turn.failed ??= { code: "failed", message: "這次步驟太多，沒有做完。換個說法再問一次。" };
        else if (m.subtype === "error_max_budget_usd") turn.failed ??= { code: "quota", message: "這段對話的用量到上限了，開一個新對話繼續。" };
        else if (m.subtype !== "success" || m.is_error) turn.failed ??= explainFailure(m.subtype === "success" ? m.result : (m.errors ?? []).join("; "));
        turn.finish();
        return;
      }
    }
  }

  private stopThinking(turn: Turn) {
    if (turn.thinkingFrom != null && turn.thinkingMs == null) turn.thinkingMs = Date.now() - turn.thinkingFrom;
  }

  private lastSuggestion: ((text: string) => void) | null = null;

  /** The SDK's running totals of this session, as last recorded (per thread, so a resumed session doesn't count its past again). */
  private totals: UsageTotals | null | undefined;

  /** Record this turn's share of the session's usage: per model to the ledger, its cost on the turn. */
  private async account(turn: Turn) {
    if (!turn.totals) return;
    const signedIn = !!this.owner.userId && !!process.env.DATABASE_URL;
    if (this.totals === undefined) this.totals = signedIn ? await threadTotals(this.owner.userId!, this.owner.threadId).catch(() => null) : null;
    const d = usageDelta(this.totals, turn.totals);
    this.totals = turn.totals;
    turn.costUsd = d.cost;
    for (const [model, v] of Object.entries(d.models)) await recordUsage({ kind: "chat", model, inputTokens: v.in, outputTokens: v.out, costUsd: v.cost });
    if (signedIn) await saveThreadTotals(this.owner.userId!, this.owner.threadId, turn.totals).catch(() => {});
  }

  /* -------- driving it -------- */

  /** Run one turn: push the student's message, stream until the result. */
  async send(req: AgentRequest, emit: (e: AgentEvent) => void, signal: AbortSignal): Promise<StoredMessage> {
    this.lastUsed = Date.now();
    const { runId, token } = openRun(emit);
    const messageId = crypto.randomUUID();
    let finish!: () => void;
    const completed = new Promise<void>((r) => (finish = r));
    const turn: Turn = {
      runId,
      token,
      emit,
      messageId,
      model: pickModel(req.model),
      share: new Set(req.share),
      now: req.now,
      steps: new Map(),
      text: "",
      thinking: "",
      thinkingFrom: null,
      approvals: [],
      todos: [],
      sources: [],
      artifacts: [],
      suggestions: [],
      failed: null,
      startedAt: Date.now(),
      firstToken: null,
      cancelled: false,
      finish,
      completed,
    };
    this.turn = turn;
    emit({ type: "start", runId, token, threadId: this.owner.threadId, messageId, model: turn.model, ...(this.owner.userId ? {} : { session: signSession(this.sessionId) }) });

    // model and thinking can change between turns of the same session
    if (turn.model !== this.model) {
      await this.q.setModel(turn.model).catch(() => {});
      this.model = turn.model;
    }
    const deep = !!req.deep;
    if (deep !== this.deep) {
      const supports = (await listModels()).find((x) => x.id === turn.model)?.thinking ?? true;
      await this.q.setMaxThinkingTokens(deep && supports ? 8000 : 0, deep && supports ? "summarized" : undefined).catch(() => {});
      this.deep = deep;
    }

    const onAbort = () => {
      turn.cancelled = true;
      void this.interrupt();
    };
    signal.addEventListener("abort", onAbort);
    // a slash command runs one of the study skills (the CLI expands it before the model sees it)
    const slash = /^\/(nook:[a-z-]+)/.exec(req.message.text.trim());
    if (slash) this.stepOut({ id: `skill-${req.message.id}`, name: "Skill", kind: "skill", status: "done", input: { skill: slash[1] }, summary: `/${slash[1]}` });
    const images = req.images ?? [];
    this.input.push({
      type: "user",
      message: {
        role: "user",
        content: images.length
          ? [...images.map((im) => ({ type: "image" as const, source: { type: "base64" as const, media_type: im.mediaType, data: im.data } })), { type: "text" as const, text: req.message.text }]
          : req.message.text,
      },
      parent_tool_use_id: null,
      uuid: req.message.id as `${string}-${string}-${string}-${string}-${string}`,
      origin: { kind: "human" },
    } as SDKUserMessage);

    await completed;
    signal.removeEventListener("abort", onAbort);
    this.stopThinking(turn);
    await this.account(turn);
    if (turn.stats) emit({ type: "stats", stats: turn.stats, costUsd: turn.costUsd });
    if (!turn.cancelled && turn.failed) emit({ type: "error", ...turn.failed });
    emit({ type: "complete" });
    this.turn = null;
    this.lastUsed = Date.now();

    // the SDK's prompt suggestion arrives a moment after the result
    if (!turn.cancelled && !turn.failed && !signal.aborted) {
      const s = await new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 6000);
        this.lastSuggestion = (text) => {
          clearTimeout(timer);
          resolve(text);
        };
      });
      this.lastSuggestion = null;
      if (s) {
        turn.suggestions.push(s);
        emit({ type: "suggestion", text: s });
      }
    }
    closeRun(runId);
    if (this.owner.userId && turn.costUsd) await addCost(this.owner.userId, turn.costUsd).catch(() => {});

    const steps = [...turn.steps.values()].map((s) => (s.status === "running" ? { ...s, status: "cancelled" as const } : s));
    return {
      id: messageId,
      role: "assistant",
      text: turn.text,
      createdAt: Date.now(),
      data: {
        ...(turn.thinking ? { thinking: turn.thinking, thinkingMs: turn.thinkingMs } : {}),
        ...(steps.length ? { steps } : {}),
        ...(turn.ask ? { ask: turn.ask } : {}),
        ...(turn.approvals.length ? { approvals: turn.approvals } : {}),
        ...(turn.todos.length ? { todos: turn.todos } : {}),
        ...(turn.sources.length ? { sources: turn.sources } : {}),
        ...(turn.artifacts.length ? { artifacts: turn.artifacts } : {}),
        ...(turn.suggestions.length ? { suggestions: turn.suggestions } : {}),
        ...(turn.stats ? { stats: turn.stats } : {}),
        ...(turn.costUsd != null ? { costUsd: turn.costUsd } : {}),
        model: turn.model,
        ...(turn.lastUuid ? { sdkUuid: turn.lastUuid } : {}),
        state: turn.cancelled ? "cancelled" : turn.failed ? "error" : "complete",
        ...(turn.failed ? { error: turn.failed.message, errorCode: turn.failed.code } : {}),
      },
    };
  }

  /** Put something into the session without asking for a reply (a nudge it gave, a local command). */
  append(text: string) {
    this.silent++;
    this.input.push({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null, shouldQuery: false } as SDKUserMessage);
  }

  async interrupt() {
    await this.q.interrupt().catch(() => {});
  }

  async setPermission(p: PermissionPref) {
    if (p === this.permission) return;
    this.permission = p;
    await this.q.setPermissionMode(p === "plan" ? "plan" : "default").catch(() => {});
  }

  get busy() {
    return this.turn !== null;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.input.end();
    this.q.close();
    live.delete(this.key);
  }
}

/* ---------------- the registry ---------------- */

/** The live session for a thread, opening (or resuming) one when needed. */
export async function getSession(owner: Owner, opts: { sessionId: string | null; model: string; permission: PermissionPref; share: Set<ShareId>; history?: { role: string; text: string }[] }) {
  const key = keyOf(owner);
  const have = live.get(key);
  if (have && !have.closed && have.credsId === creds().id) return have;
  if (have && !have.closed) have.close();
  // make room: close the longest-idle sessions that are not in a turn
  const idle = [...live.values()].filter((s) => !s.busy).sort((a, b) => a.lastUsed - b.lastUsed);
  while (live.size >= MAX_LIVE && idle.length) idle.shift()!.close();
  await discover(); // the fast model and fallbacks are picked from the gateway's list
  const providerSearch = opts.model === TEST_MODEL ? false : await Promise.race([providerWebSearch(opts.model), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))]);
  if (live.get(key) && !live.get(key)!.closed && live.get(key)!.credsId === creds().id) return live.get(key)!;
  const s = new LiveSession(owner, {
    sessionId: opts.sessionId ?? crypto.randomUUID(),
    resume: !!opts.sessionId,
    model: opts.model,
    permission: opts.permission,
    share: opts.share,
    history: opts.history,
    providerSearch,
  });
  live.set(key, s);
  return s;
}

export const findSession = (owner: Owner) => {
  const s = live.get(keyOf(owner));
  return s && !s.closed ? s : null;
};

// close sessions nobody has used for a while (they resume from the store on the next message)
const sweep = globalThis as { __nookSweep?: ReturnType<typeof setInterval> };
sweep.__nookSweep ??= setInterval(() => {
  for (const s of live.values()) if (!s.busy && Date.now() - s.lastUsed > IDLE_MS) s.close();
}, 60_000);
sweep.__nookSweep.unref?.();
