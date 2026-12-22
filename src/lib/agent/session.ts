import { mkdirSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cleanPath, insideWorkspace, materialize, putWorkspaceFile, syncBack, workspaceDir } from "./workspace";
import { fileBytes } from "@/lib/study/library";
import { figureRef, pagePicture } from "@/lib/study/page-views";
import { makeDocx, makePptx, makeXlsx } from "./make-files";
import { makePdf } from "./make-pdf";
import { LIMITS as RUN_LIMITS, runCode } from "./run-code";
import { sandboxOn, shell } from "./sandbox";
import { builtIn } from "./commands";
import { readSlash } from "./skill-md";
import type { ThinkLevel } from "./think";
import { hasKana, traditional } from "./traditional";
import { materializeSkills, skillsVersion } from "./user-skills";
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
import { agentEnv, pluginDir } from "./env";
import { explainFailure } from "./errors";
import { apiMessage } from "@/i18n/errors";
import type { Lang } from "@/i18n/lang";
import { addFollowup, dueFollowups, forget, openFollowups, readMemory, recall, recentEpisodes, remember } from "./memory";
import { TEST_MODEL, canSee, discover, modelSize, pickModel, sizeEnv, testModelOn, thinkEnv, thinkOn } from "./models";
import { PlanInput, getPlan, markProgress, planStatus, savePlan } from "./plans";
import { MEMORY_RULES, NO_SHELL, PERSONA, SHELL_RULES, SIGNED_OUT, WORKING, buildContext, nowNote } from "./prompt";
import type { AgentErrorCode, AgentEvent, Artifact, JobRef, AgentRequest, Approval, AskQuestion, Source, Step, StoredMessage, Todo, TurnStats } from "./protocol";
import { providerWebSearch, searchFailed, searchBackend, searchWeb } from "./search";
import { postgresSessionStore } from "./session-store";
import { addCost, knownCost, recordUsage, usageDelta } from "./usage";
import { saveThreadTotals, threadTotals, type UsageTotals } from "./threads";
import { creds } from "./creds";
import { PAGE_TOOLS, PAGE_TOOL_NAMES, type PageToolName, type ShareId } from "./tool-specs";
import { listFiles, subjectNames } from "@/lib/study/library";
import { startStudyJob } from "@/lib/study/agent-job";
import { listJobs } from "@/lib/study/jobs";
import { studyTools } from "./study-tools";
import { logFailure } from "@/lib/log";
import { CUT, looksCut } from "./cut";
import { GO_ON, TAKE_BACK, announcesNext, emptyClaim } from "./claims";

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
// a skill that builds something (scripts, checks, looking at the result) takes many more steps than an answer
const MAX_TURNS = Number(process.env.NOOK_AGENT_MAX_TURNS || (sandboxOn() ? 250 : 60));
/** How often a turn that stopped halfway is sent on (each time only after it got something done). */
const MAX_SENT_ON = 40;
/** …and how many pushes in a row may come to nothing (a model that stalls often moves again on the next one). */
const MAX_IDLE = 6;
const N = "mcp__nook__";

type PermissionPref = "ask" | "auto" | "plan";

export interface Owner {
  userId: string | null;
  threadId: string;
}

interface Turn {
  /** /compact or /context: about the conversation, not a question for the model */
  command?: "compact" | "context";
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
  /** the last reasoning token: time waiting on a slow or failing gateway afterwards isn't "thinking" */
  thinkingLast?: number;
  thinkingMs?: number;
  ask?: StoredMessage["data"]["ask"];
  approvals: NonNullable<StoredMessage["data"]["approvals"]>;
  todos: Todo[];
  sources: Source[];
  artifacts: Artifact[];
  jobs: JobRef[];
  suggestions: string[];
  stats?: TurnStats;
  totals?: UsageTotals;
  costUsd?: number;
  failed: { message: string; code: AgentErrorCode } | null;
  startedAt: number;
  firstToken: number | null;
  cancelled: boolean;
  /** its page left (closed, asleep) and it goes on: what needs the page is refused with why */
  detached?: boolean;
  /** an answer that claimed something nothing did, taken back once (claims.ts) */
  takenBack?: string;
  /** sent on after stopping halfway: how often, and how many steps it had done by then */
  sentOn?: { times: number; steps: number; idle: number; said: string };
  /** its last words were about a step it did not take, or its list has work left */
  unfinished?: boolean;
  lastUuid?: string;
  /** there is Japanese in it, which shares characters with Simplified Chinese */
  japanese?: boolean;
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

const secret = () => {
  const s = process.env.BETTER_AUTH_SECRET || process.env.NOOK_AGENT_SECRET;
  if (s) return s;
  // a guessable fallback would let anyone mint a handle for any signed-out session
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_SECRET is not set");
  return "nook-dev-secret";
};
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

class LiveSession {
  /** whose key this session runs on (a switch between Nook's and the student's own starts a new process) */
  readonly credsId = creds().id;
  readonly key: string;
  /** the person's workspace on disk (cwd); its lasting copy is in Postgres (workspace.ts) */
  readonly dir: string;
  /** the disk copy restored from the lasting one, before the first turn */
  private ready: Promise<void>;
  /** false: the workspace could not be put back on disk whole, so a file missing there says nothing */
  private restored = true;
  readonly owner: Owner;
  sessionId: string;
  model: string;
  /** how much the session thinks now; "off" as it opened (fixed in its environment, see `opened`) */
  private think: ThinkLevel = "off";
  /** the person's own skills: their names, and what the SDK calls them */
  private readonly own: { name: string; ref: string }[];
  /** what a session can't change once it is open: the model's size, and thinking switched off */
  readonly opened: string;
  permission: PermissionPref;
  private q: Query;
  private input = new Pushable();
  private turn: Turn | null = null;
  /** the student's language for the words that reach them (set from each turn's request) */
  private lang: Lang = "zh-TW";
  /** results of transcript-only appends (a nudge), which are not turns */
  /** things the session should know before its next reply (a nudge it gave, a local command), carried in that reply's own message */
  private notes: string[] = [];
  private alwaysAllow = new Set<string>();
  /** tool_use ids per tool name, in call order (PreToolUse), so a page result lands on its step */
  private calls = new Map<string, string[]>();
  lastUsed = Date.now();
  closed = false;
  /** which version of the person's skills this session started with (a change restarts it) */
  readonly skillsVersion: number;
  /** the person's own skills on disk: the companion may read there (a skill's reference files), not write */
  private readonly pluginDir: string | null;
  /** the provider runs web_search for the session's starting model (the SDK's WebSearch tool is on) */
  readonly providerSearch: boolean;

  constructor(
    owner: Owner,
    opts: {
      sessionId: string;
      resume: boolean;
      model: string;
      permission: PermissionPref;
      share: Set<ShareId>;
      history?: { role: string; text: string }[];
      providerSearch: boolean;
      /** the person's own skills, written out as the "mine" plugin */
      mine?: { dir: string; skills: { name: string; ref: string }[] } | null;
      skillsVersion?: number;
      think: ThinkLevel;
    },
  ) {
    this.opened = fixedAtOpen(opts.model, opts.think);
    this.skillsVersion = opts.skillsVersion ?? 0;
    this.pluginDir = opts.mine?.dir ?? null;
    this.own = opts.mine?.skills ?? [];
    this.owner = owner;
    this.key = keyOf(owner);
    this.dir = workspaceDir({ userId: owner.userId, key: this.key });
    // the CLI starts in this folder right away (query() below): it must exist before, or the process dies silently
    mkdirSync(this.dir, { recursive: true });
    this.ready = (owner.userId ? materialize(owner.userId, this.dir) : Promise.resolve()).catch((e) => {
      this.restored = false;
      logFailure("restoring the companion's workspace")(e);
    });
    this.sessionId = opts.sessionId;
    this.model = opts.model;
    this.permission = opts.permission;
    // search: the provider's own web_search when it has one, else Nook's search_web (when a backend is set)
    this.providerSearch = opts.providerSearch;
    const webSearch = opts.providerSearch;
    const signedIn = !!owner.userId;
    // only one the owner named: another model answering (and being paid for) under this one's name is theirs to decide
    const fallback = process.env.NOOK_AGENT_FALLBACK_MODEL;

    this.q = query({
      prompt: this.input,
      options: {
        model: opts.model,
        ...(fallback && fallback !== opts.model ? { fallbackModel: fallback } : {}),
        // skills written for Claude Code say "Bash": that is the sandbox here
        ...(signedIn && sandboxOn() ? { toolAliases: { Bash: `${N}bash` } } : {}),
        stderr: (d) => {
          this.stderr = (this.stderr + d).slice(-2000);
        },
        ...(opts.resume ? { resume: opts.sessionId } : { sessionId: opts.sessionId }),
        systemPrompt: PERSONA + WORKING + (signedIn ? MEMORY_RULES : SIGNED_OUT) + (signedIn && sandboxOn() ? SHELL_RULES : NO_SHELL),
        // each person's own folder: the file tools work here and nowhere else (fileGuard)
        cwd: this.dir,
        env:
          opts.model === TEST_MODEL && testModelOn()
            ? {
                ...agentEnv(),
                ANTHROPIC_BASE_URL: process.env.NOOK_AGENT_TEST_BASE_URL,
                ANTHROPIC_API_KEY: "scripted",
                ANTHROPIC_SMALL_FAST_MODEL: TEST_MODEL,
                ANTHROPIC_DEFAULT_HAIKU_MODEL: TEST_MODEL,
              }
            : { ...agentEnv(), ...sizeEnv(opts.model), ...thinkEnv(opts.model, opts.think === "off") },
        settingSources: [],
        // a skill is a text someone uploaded: the commands Claude Code would run for it on this machine (hooks in its front
        // matter, !`…` in its body) stay off. The hooks below are code of ours, not commands, and still run.
        settings: { disableAllHooks: true, disableSkillShellExecution: true },
        strictMcpConfig: true,
        sessionStore: process.env.DATABASE_URL ? postgresSessionStore(owner.userId) : undefined,
        tools: ["AskUserQuestion", "TaskCreate", "TaskUpdate", "TaskList", "Agent", "Skill", "WebFetch", ...FILE_TOOLS, ...(webSearch ? ["WebSearch"] : [])],
        // allowed up front, so the SDK warns (CLAUDE_SDK_CAN_USE_TOOL_SHADOWED) that canUseTool isn't asked for them:
        // on purpose. What needs the student's OK is never here (needsOk), and where these tools may reach (the
        // workspace) and when (not in 只給建議) is decided by the PreToolUse hook, which sees every call.
        allowedTools: [
          // the workspace is theirs to work in (Cowork's folder): reading and writing there needs no question each time
          ...FILE_TOOLS,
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
        // helpers get the search that surely works: the provider's when known, else Nook's
        agents: companionAgents({
          signedIn,
          web: true,
          shell: signedIn && sandboxOn(),
          search: providerWebSearch(opts.model) === true ? "WebSearch" : searchBackend() ? `${N}search_web` : webSearch ? "WebSearch" : null,
        }),
        plugins: [{ type: "local", path: pluginDir() }, ...(opts.mine ? [{ type: "local" as const, path: opts.mine.dir }] : [])],
        skills: ["nook:plan", "nook:split", "nook:quiz", "nook:explain", "nook:review", ...(opts.mine?.skills.map((s) => s.ref) ?? [])],
        hooks: this.hooks(),
        canUseTool: this.canUseTool,
        permissionMode: opts.permission === "plan" ? "plan" : "default",
        planModeInstructions: "只給建議、不動手：可以查資料和排想法，但不要改學生的任務、計時器或畫面。把建議寫清楚，讓他自己決定要不要做。",
        thinking: { type: "disabled" },
        includePartialMessages: true,
        promptSuggestions: true,
        agentProgressSummaries: true,
        // in dollars of Claude's price list: it says nothing about another model (those are held by turns)
        ...(knownCost(opts.model, 0) != null ? { maxBudgetUsd: SESSION_USD } : {}),
        // long work (a whole handout, slides and a sheet from a book) takes many steps; the budget is the real cap
        maxTurns: MAX_TURNS,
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
          if (turn.detached) {
            step({ id, name, status: "error", input, summary: "學生離開了頁面" });
            return say({ error: "學生離開了頁面，這一步要在頁面上做，沒有執行。先做不用頁面的部分（工作區、檔案、資料），回覆裡說哪些等他回來再做。" }, true);
          }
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
    // real files out (Cowork's documents): built in Node into the workspace, each a card to open and download
    const made = async (name: string, path: string, bytes: Buffer) => {
      const saved = await putWorkspaceFile(ownerId!, path, bytes, { dir: this.dir });
      this.addArtifact({ kind: "file", id: `file:${saved.path}`, title: saved.path.split("/").pop() ?? saved.path, path: saved.path });
      step({ id: callId(name), name, status: "done", input: { path: saved.path }, summary: saved.path });
      return say({ saved: saved.path, bytes: saved.size, note: "學生在對話裡看得到這個檔案、能打開和下載，回覆只要說寫在哪裡、裡面有什麼。" });
    };
    /** a figure a document names: a page of the student's PDF, or a picture in the workspace */
    const picture = async (url: string) => {
      const ref = figureRef(url);
      if (ref) return pagePicture(ownerId!, ref.id, ref.page, ref.crop);
      const clean = cleanPath(decodeURI(url));
      const full = clean && /\.(png|jpe?g)$/i.test(clean) ? path.join(/* turbopackIgnore: true */ this.dir, clean) : null;
      return full && (await insideWorkspace(this.dir, full)) ? readFile(/* turbopackIgnore: true */ full) : null;
    };
    const fileName = z.string().min(1).max(160).describe("工作區裡的路徑，例如「講義/第三章 導數.docx」；副檔名會自動補上");
    const partFiles = z.array(z.string().max(300)).max(60).optional().describe("長文件用這個代替 markdown：先用 Write 把每一節寫成工作區的 .md（例如 draft/01.md），這裡依順序列出路徑，會接成一份");
    /** the text of a document: given whole, or in parts written to the workspace first */
    const textOf = async (a: { markdown?: string; files?: string[] }) => {
      const parts: string[] = [];
      for (const p of a.files ?? []) {
        const clean = cleanPath(p);
        const full = clean ? path.join(/* turbopackIgnore: true */ this.dir, clean) : "";
        const text = clean && (await insideWorkspace(this.dir, full)) ? await readFile(/* turbopackIgnore: true */ full, "utf8").catch(() => null) : null;
        if (text === null) throw new Error(`讀不到 ${p}`);
        parts.push(text.trim());
      }
      if (a.markdown?.trim()) parts.push(a.markdown);
      if (!parts.length) throw new Error("沒有內容：給 markdown 或 files");
      const text = parts.join("\n\n");
      if (looksCut(text)) throw new Error(CUT);
      return traditional(text);
    };
    const withExt = (p: string, ext: string) => (p.toLowerCase().endsWith(`.${ext}`) ? p : `${p}.${ext}`);
    const fileTools = ownerId
      ? [
          tool(
            "make_docx",
            "做一份 Word 文件（.docx）放進工作區：講義、讀書指南、報告、考卷。內容用 Markdown 寫（標題、段落、粗體、條列、編號、表格、引用、程式碼、$$LaTeX$$ 公式）。學生要能帶走、列印、再修改的文件就用這個。",
            { path: fileName, title: z.string().min(1).max(120), markdown: z.string().max(200_000).optional(), files: partFiles },
            async (a) => {
              try {
                return await made("make_docx", withExt(a.path, "docx"), await makeDocx(a.title, await textOf(a)));
              } catch (e) {
                return say({ error: e instanceof Error ? e.message : "做不出來" }, true);
              }
            },
          ),
          tool(
            "run_code",
            '在沙盒裡跑一段 JavaScript：計算、統計、整理表格（CSV）、算出要畫圖的數字、驗算答案。沒有網路、檔案系統和套件；要用工作區的檔案就把路徑放進 read，程式裡用 readFile("路徑") 讀；writeFile("路徑", 文字) 會把檔案存進工作區。console.log 印出的和最後一行的值會回給你。最多跑 5 秒、64 MB。',
            {
              code: z.string().min(1).max(50_000),
              read: z.array(z.string().max(300)).max(10).optional().describe("要給程式讀的工作區檔案路徑"),
            },
            async (a) => {
              const id = callId("run_code");
              const files: Record<string, string> = {};
              for (const p of a.read ?? []) {
                const clean = cleanPath(p);
                const full = clean ? path.join(/* turbopackIgnore: true */ this.dir, clean) : "";
                if (!clean || !(await insideWorkspace(this.dir, full))) return say({ error: `${p} 不在工作區裡` }, true);
                const text = await readFile(/* turbopackIgnore: true */ full, "utf8").catch(() => null);
                if (text === null) return say({ error: `讀不到 ${p}` }, true);
                if (Buffer.byteLength(text) > RUN_LIMITS.fileBytes) return say({ error: `${p} 太大（最多 2 MB）` }, true);
                files[p] = text;
              }
              const r = await runCode(a.code, files);
              const saved: string[] = [];
              for (const [p, text] of Object.entries(r.files)) {
                const clean = cleanPath(p);
                const full = clean ? path.join(/* turbopackIgnore: true */ this.dir, clean) : "";
                if (!clean || !(await insideWorkspace(this.dir, full, { write: true }))) continue;
                await mkdir(/* turbopackIgnore: true */ path.dirname(full), { recursive: true });
                await writeFile(/* turbopackIgnore: true */ full, text);
                saved.push(clean);
              }
              step({
                id,
                name: "run_code",
                status: r.ok ? "done" : "error",
                input: { code: a.code.slice(0, 2000), read: a.read },
                summary: r.ok ? `跑完（${r.ms} ms）${saved.length ? `，寫了 ${saved.join("、")}` : ""}` : (r.error ?? "失敗"),
              });
              return say({ ok: r.ok, output: r.output || "（沒有印出東西）", ...(r.error ? { error: r.error } : {}), ...(saved.length ? { saved } : {}) }, !r.ok);
            },
          ),
          ...(sandboxOn()
            ? [
                tool(
                  "bash",
                  "在你的沙盒電腦裡執行 bash 指令，工作目錄就是工作區。有 Python 3（numpy、scipy、sympy、pandas、matplotlib、pillow、pikepdf、pdfplumber、python-docx、python-pptx…）、Node（playwright、katex、docx、pptxgenjs…）、Chromium、poppler、pandoc、imagemagick、中文字型。沒有網路：npm install 會連到已裝好的套件，其他裝不了。技能資料夾也在同一個路徑，可以直接執行裡面的程式。指令改動的檔案會回到工作區。timeout 是秒數，預設 120，最多 600；背景程式在指令結束時會被關掉。",
                  { command: z.string().min(1).max(100_000), timeout: z.number().int().min(1).max(600).optional() },
                  async (a) => {
                    const id = callId("bash");
                    const line = a.command.trim().split("\n")[0].slice(0, 100);
                    try {
                      const r = await shell(this.dir, a.command, (a.timeout ?? 120) * 1000);
                      const ok = r.code === 0 && !r.stopped;
                      step({ id, name: "bash", status: ok ? "done" : "error", input: { command: a.command.slice(0, 4000) }, summary: line });
                      return say(
                        {
                          exit: r.code,
                          output: r.output || "（沒有輸出）",
                          ...(r.stopped ? { note: "超過時間或記憶體上限，被停下來了。" } : {}),
                          ...(r.changed.length ? { changed: r.changed.slice(0, 40) } : {}),
                          ...(r.tooBig.length ? { notKept: r.tooBig.slice(0, 10) } : {}),
                        },
                        !ok,
                      );
                    } catch (e) {
                      logFailure("running a command in the sandbox", "error")(e);
                      step({ id, name: "bash", status: "error", input: { command: a.command.slice(0, 4000) }, summary: line });
                      return say({ error: "沙盒現在連不上，指令沒有執行。" }, true);
                    }
                  },
                ),
              ]
            : []),
          tool(
            "make_pdf",
            "做一份 PDF 放進工作區：要直接列印、傳給別人、不需要再改的講義、考卷、重點整理。內容用 Markdown 寫（標題、條列、表格、引用、程式碼、$行內公式$ 和 $$獨立公式$$），排成 A4、有頁碼，公式是真的數學排版。圖用 ![圖說](網址) 單獨一段：學生投影片裡的圖寫 /api/study/files/<檔案id>/pages/<頁碼>?crop=左,上,右,下（佔整頁的百分比，只框那張圖，不要框到標題和旁邊的字），工作區的圖寫路徑。要能再修改的用 make_docx。",
            { path: fileName, title: z.string().min(1).max(120), markdown: z.string().max(200_000).optional(), files: partFiles },
            async (a) => {
              try {
                return await made("make_pdf", withExt(a.path, "pdf"), await makePdf(a.title, await textOf(a), { picture }));
              } catch (e) {
                return say({ error: e instanceof Error ? e.message : "做不出來" }, true);
              }
            },
          ),
          tool(
            "make_pptx",
            "做一份簡報（.pptx）放進工作區：上台報告、讀書會、考前重點投影片。第一張是標題頁，之後每張一個重點：title 加 bullets（兩個空白開頭是下一層），或 table（第一列是表頭），或 chart（bar 長條／line 折線／pie 圓餅：labels 加一到六組 series 數字，打開後還能在 PowerPoint 裡編輯）；notes 是講者備註。一張不要超過 6 點。",
            {
              path: fileName,
              title: z.string().min(1).max(120),
              subtitle: z.string().max(200).optional(),
              slides: z
                .array(
                  z.object({
                    title: z.string().min(1).max(120),
                    bullets: z.array(z.string().max(300)).max(12).optional(),
                    table: z
                      .array(z.array(z.string().max(200)).max(8))
                      .max(15)
                      .optional(),
                    chart: z
                      .object({
                        type: z.enum(["bar", "line", "pie"]),
                        labels: z.array(z.string().max(60)).min(1).max(40),
                        series: z
                          .array(z.object({ name: z.string().max(60), values: z.array(z.number()).max(40) }))
                          .min(1)
                          .max(6),
                        unit: z.string().max(8).optional(),
                      })
                      .optional(),
                    notes: z.string().max(3000).optional(),
                  }),
                )
                .min(1)
                .max(40),
            },
            async (a) => {
              try {
                return await made("make_pptx", withExt(a.path, "pptx"), await makePptx(a.title, a.slides, a.subtitle));
              } catch (e) {
                return say({ error: e instanceof Error ? e.message : "做不出來" }, true);
              }
            },
          ),
          tool(
            "make_xlsx",
            "做一份試算表（.xlsx）放進工作區：讀書時數統計、單字表、成績表、讀書計畫表。每個工作表有 columns（表頭）和 rows（數字就寫數字）。",
            {
              path: fileName,
              sheets: z
                .array(
                  z.object({
                    name: z.string().min(1).max(31),
                    columns: z.array(z.string().max(100)).min(1).max(30),
                    rows: z.array(z.array(z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])).max(30)).max(5000),
                  }),
                )
                .min(1)
                .max(10),
            },
            async (a) => {
              try {
                return await made("make_xlsx", withExt(a.path, "xlsx"), await makeXlsx(a.sheets));
              } catch (e) {
                return say({ error: e instanceof Error ? e.message : "做不出來" }, true);
              }
            },
          ),
        ]
      : [];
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
          ...studyTools(ownerId, {
            threadId: this.owner.threadId,
            callId,
            step,
            say,
            sees: () => canSee(this.model),
            context: () => modelSize(this.model).context,
            artifact: (a) => this.addArtifact(a),
            subjectIdOf,
            cite: (url, title) => this.addSource(url, title),
          }),
          tool(
            "start_study_job",
            "把需要讀很多資料、花幾分鐘的整理工作放到背景做（例如「把這三份講義整理成期中複習包」「把整本講義做成筆記」「從這些資料出 20 題」）。學生可以繼續用 Nook，做好會出現在對話裡並提醒他。files 是 list_materials 給的檔案 id（不給就是 subject 這一科全部已讀好的檔案）。brief 寫清楚要做成什麼樣子。少量資料、馬上能回答的不要用這個。",
            {
              kind: z.enum(["pack", "note", "quiz"]),
              title: z.string().min(1).max(120),
              brief: z.string().min(1).max(4000),
              files: z.array(z.string()).max(12).optional(),
              subject: z.string().max(40).optional(),
            },
            async (a) => {
              const id = callId("start_study_job");
              try {
                const running = (await listJobs(ownerId, 20)).filter((j) => j.status === "running" && j.kind.startsWith("study-")).length;
                if (running >= 2) throw new Error("已經有兩件背景工作在做了，等它們做完再開新的");
                let fileIds = a.files ?? [];
                if (!fileIds.length) {
                  const sid = a.subject ? await subjectIdOf(a.subject) : undefined;
                  fileIds = (await listFiles(ownerId, a.subject ? (sid ?? "__none__") : undefined)).filter((f) => f.status !== "failed").map((f) => f.id);
                }
                const jobId = await startStudyJob(ownerId, {
                  threadId: this.owner.threadId,
                  kind: a.kind,
                  title: a.title,
                  brief: a.brief,
                  fileIds,
                  subject: a.subject ?? null,
                  model: this.turn?.model,
                  think: this.think,
                  lang: this.lang,
                });
                const ref: JobRef = { id: jobId, title: a.title, kind: a.kind };
                if (this.turn) {
                  this.turn.jobs.push(ref);
                  this.turn.emit({ type: "job", job: ref });
                }
                step({ id, name: "start_study_job", status: "done", input: { title: a.title, files: fileIds.length }, summary: `在背景整理「${a.title}」· ${fileIds.length} 份資料` });
                return say({ started: true, jobId, files: fileIds.length, note: "已經在背景開始了。跟學生說一聲（他可以繼續做別的，好了會提醒他），不要自己再寫一份。" });
              } catch (e) {
                step({ id, name: "start_study_job", status: "error", input: { title: a.title }, summary: e instanceof Error ? e.message : "開始不了" });
                return say({ error: e instanceof Error ? e.message : "開始不了" }, true);
              }
            },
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
    return createSdkMcpServer({ name: "nook", version: "3.0.0", tools: [...page, ...search, ...serverTools, ...fileTools] });
  }

  /* -------- hooks -------- */

  private hooks(): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
    const uid = this.owner.userId;
    const h = (fn: (input: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>): HookCallbackMatcher[] => [
      { hooks: [async (input) => (await fn(input as unknown as Record<string, unknown>)) as never] },
    ];
    const dir = this.dir;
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
        // a refused call fires no PostToolUse: close its step here (failed, with why), or it shows "running" for good
        const deny = (why: string) => {
          this.afterTool(name, id, i.tool_input, why, i.agent_id ? String(i.agent_id) : undefined, true);
          return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: why } };
        };
        // 只給建議: only what reads (the SDK's plan mode doesn't stop tools allowed up front, like Write)
        if (this.permission === "plan" && !planSafe(name)) return deny("現在是「只給建議」：不能動手（寫檔、改任務、計時器、畫面、記憶都不行）。把建議寫在回覆裡，讓學生自己決定要不要做。");
        if (name.startsWith(N)) this.calls.set(name, [...(this.calls.get(name) ?? []), id]);
        // the provider's search belongs to the starting model; after a switch it may not exist
        if (name === "WebSearch" && providerWebSearch(this.model) === false) return deny(searchBackend() ? "這個模型不能用內建搜尋，改用 search_web。" : "這個模型不能上網搜尋。");
        // policy: only Nook's own subagents; no nested delegation
        if (name === "Agent" || name === "Task") {
          const type = (i.tool_input as { subagent_type?: string })?.subagent_type;
          const allowed = Object.keys(companionAgents({ signedIn: !!uid, web: true }));
          if (i.agent_id) return deny("助手不能再找別的助手。");
          // a skill may name a helper of its own (Explore, code-reviewer…): the general one does it
          const as = type && allowed.includes(type) ? type : allowed.includes("general-purpose") ? "general-purpose" : null;
          if (!as) return deny(`只能交給這些助手：${allowed.join("、")}（subagent_type 必填）。`);
          // a helper's answer belongs in this turn: run it in the foreground (the SDK defaults to background)
          return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...(i.tool_input as object), subagent_type: as, run_in_background: false } } };
        }
        // the file tools stay in the person's workspace (subagents' too): outside it, or into .claude/, is refused with why
        if (FILE_TOOLS.includes(name)) {
          const why = await fileGuard(dir, { tool_name: name, tool_input: (i.tool_input ?? {}) as Record<string, unknown> }, { readOnly: this.pluginDir });
          if (why) return deny(why);
        }
        return {};
      }),
      PostToolUse: h(async (i) => {
        this.afterTool(String(i.tool_name), String(i.tool_use_id), i.tool_input, i.tool_response, i.agent_id ? String(i.agent_id) : undefined, false);
        return this.afterSearch("PostToolUse", String(i.tool_name), JSON.stringify(i.tool_response ?? ""));
      }),
      PostToolUseFailure: h(async (i) => {
        this.afterTool(String(i.tool_name), String(i.tool_use_id), i.tool_input, i.error ?? "失敗", i.agent_id ? String(i.agent_id) : undefined, true);
        return this.afterSearch("PostToolUseFailure", String(i.tool_name), String(i.error ?? ""));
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
      Stop: h(async (i) => {
        const turn = this.turn;
        // "started, I'll tell you when it's done" with nothing started: taken back, and sent to really do it (once)
        if (turn && !turn.cancelled && !turn.takenBack) {
          // what was streamed before this hook is counted first
          await new Promise((r) => setTimeout(r, 30));
          const said = turn.text || String(i.last_assistant_message ?? "");
          const claim = await this.claimed(turn, said);
          if (claim) {
            console.warn(`[agent] ${turn.model} claimed ${claim === "job" ? "background work" : "a change"} nothing did: sent back`);
            turn.takenBack = said;
            turn.text = "";
            turn.emit({ type: "retract" });
            return { decision: "block", reason: TAKE_BACK[claim] };
          }
        }
        // "03 is done, now 04" and then nothing: work stopped halfway goes on. A push that got nothing done is
        // tried a few times more, in plainer words; after that the student is told it isn't finished (runTurn)
        if (turn && !turn.cancelled && !turn.jobs.length && turn.steps.size) {
          const left = turn.todos.filter((t) => t.status !== "completed").map((t) => t.subject);
          turn.unfinished = left.length > 0 || announcesNext(String(i.last_assistant_message ?? ""));
          const said = String(i.last_assistant_message ?? "").trim();
          const was = turn.sentOn ?? { times: 0, steps: 0, idle: 0, said: "" };
          // the same words again are no progress, whatever was called in between (it is going round in circles)
          const idle = turn.steps.size > was.steps && said !== was.said ? 0 : was.idle + 1;
          if (turn.unfinished && was.times < MAX_SENT_ON && idle < MAX_IDLE) {
            turn.sentOn = { times: was.times + 1, steps: turn.steps.size, idle, said };
            if (turn.text && !turn.text.endsWith("\n")) {
              turn.text += "\n\n";
              turn.emit({ type: "text", delta: "\n\n" });
            }
            return { decision: "block", reason: GO_ON(left, idle) };
          }
        }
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

  /** What this answer says was done or is going on, and wasn't (claims.ts). */
  private async claimed(turn: Turn, said: string) {
    const ran = [...turn.steps.values()].filter((s) => s.status === "done" && s.kind !== "skill");
    const done = { tools: ran.length + turn.todos.length, job: turn.jobs.length > 0, followup: ran.some((s) => s.name === "set_followup") };
    const claim = emptyClaim(said, done);
    // "still working on it" is true while a job from an earlier turn runs
    if (claim && this.owner.userId && (await listJobs(this.owner.userId, 20).catch(() => [])).some((j) => j.status === "running")) return emptyClaim(said, { ...done, job: true });
    return claim;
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

  /** A WebSearch that failed because the provider has none: remembered for the model, and the companion told to switch. */
  private afterSearch(event: "PostToolUse" | "PostToolUseFailure", tool: string, text: string): Record<string, unknown> {
    if (tool !== "WebSearch" || !searchFailed(this.model, text)) return {};
    const why = searchBackend() ? "這個模型的服務不支援內建搜尋（WebSearch）。改用 search_web 搜尋，之後都用它。" : "這個模型的服務不支援上網搜尋；憑學生的資料和你知道的回答，說清楚沒有查網路。";
    // the event name must be the hook's own, or the SDK drops the context
    return { hookSpecificOutput: { hookEventName: event, additionalContext: why } };
  }

  /** What needs the student's OK, by the current setting (放手做 still asks before reading the web). */
  needsOk(toolName: string, input: Record<string, unknown>): { title: string; detail?: string } | null {
    if (toolName === "WebFetch") return { title: "讀一個網頁", detail: String(input.url ?? "") };
    if (toolName === `${N}save_source`) return { title: "把網頁存成資料來源", detail: String(input.url ?? "") };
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
        if (inp.status === "deleted") turn.todos = turn.todos.filter((t) => t.id !== tid);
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
        ? `/${this.skillName(String(inp.skill ?? inp.command ?? ""))}`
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
        console.error("[agent] session", e instanceof Error ? e.message : e, this.stderr ? `\n${this.stderr}` : "");
        turn.failed ??= explainFailure(e, this.lang);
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
    // what the SDK could not keep or was not allowed to do: whoever runs the server learns of it
    if (m.type === "system" && m.subtype === "mirror_error") console.error("[agent] part of a conversation was not saved:", m.error);
    if (m.type === "system" && m.subtype === "session_writes_lost") console.error("[agent] the disk is full: part of a conversation was not saved");
    if (m.type === "system" && m.subtype === "permission_denied") console.warn(`[agent] ${m.tool_name} was refused by the SDK`);
    if (!turn) {
      return;
    }
    switch (m.type) {
      case "stream_event": {
        if (m.parent_tool_use_id) return; // subagents speak through their parent's step
        const ev = m.event;
        // what it says between two steps is a paragraph of its own, not the end of the last sentence
        if (ev.type === "content_block_start" && ev.content_block.type === "text" && turn.text && !/\n\s*$/.test(turn.text)) {
          turn.text += "\n\n";
          turn.emit({ type: "text", delta: "\n\n" });
        }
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
            const said = this.written(ev.delta.text);
            turn.text += said;
            turn.emit({ type: "text", delta: said });
          } else if (ev.delta.type === "thinking_delta") {
            turn.firstToken ??= Date.now() - turn.startedAt;
            turn.thinkingFrom ??= Date.now();
            turn.thinkingLast = Date.now();
            const thought = this.written(ev.delta.thinking);
            turn.thinking += thought;
            turn.emit({ type: "thinking", delta: thought });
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
          turn.emit({ type: "retry", attempt: m.attempt, max: m.max_retries, ...(m.error_status ? { status: m.error_status } : {}) });
          if (m.attempt >= 3 && !turn.text) {
            turn.failed = explainFailure(`${m.error_status ?? "network"}`, this.lang);
            void this.interrupt();
          }
        } else if (m.subtype === "task_progress") {
          const p = m as unknown as { tool_use_id?: string; summary?: string; description: string };
          if (p.tool_use_id && turn.steps.has(p.tool_use_id)) this.stepOut({ ...turn.steps.get(p.tool_use_id)!, summary: p.summary || p.description });
        } else if (m.subtype === "status" && m.status === "compacting") {
          turn.emit({ type: "notice", text: apiMessage(this.lang, "agent.compacting") });
        } else if (m.subtype === "model_refusal_no_fallback") {
          turn.failed ??= { code: "failed", message: apiMessage(this.lang, "agent.err.refused") };
        } else if (m.subtype === "model_refusal_fallback") {
          turn.emit({ type: "notice", text: apiMessage(this.lang, "agent.refusedOther") });
        } else if (m.subtype === "compact_boundary") {
          if (turn.command === "compact") {
            const k = m.compact_metadata;
            turn.text = apiMessage(this.lang, "agent.compacted", { before: k.pre_tokens.toLocaleString("en"), after: (k.post_tokens ?? 0).toLocaleString("en") });
            turn.emit({ type: "text", delta: turn.text });
          } else turn.emit({ type: "notice", text: "對話很長，夥伴整理了前面的內容（記到記憶裡）" });
        }
        return;
      }
      case "result": {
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
        // /compact with nothing to summarise says so in the CLI's words; what /context prints is a table for a terminal
        if (turn.command === "compact" && m.subtype === "success" && !turn.text) {
          turn.text = apiMessage(this.lang, "agent.compactShort");
          turn.emit({ type: "text", delta: turn.text });
        }
        // a skill that runs in a helper of its own answers here, all at once: nothing of it was streamed
        if (m.subtype === "success" && !m.is_error && !turn.command && !turn.text && !turn.takenBack && m.result.trim()) {
          turn.text = this.written(m.result.trim());
          turn.emit({ type: "text", delta: turn.text });
        }
        if (m.subtype === "error_max_turns") turn.failed ??= { code: "failed", message: apiMessage(this.lang, "agent.err.tooManySteps") };
        else if (m.subtype === "error_max_budget_usd") turn.failed ??= { code: "quota", message: apiMessage(this.lang, "agent.err.budget") };
        else if (m.stop_reason === "refusal") turn.failed ??= { code: "failed", message: apiMessage(this.lang, "agent.err.refused") };
        else if (m.subtype !== "success" || m.is_error) turn.failed ??= explainFailure(m.subtype === "success" ? m.result : (m.errors ?? []).join("; "), this.lang);
        turn.finish();
        return;
      }
    }
  }

  /** What the model writes, in Traditional characters; Japanese (a question or an answer with kana) stays as it is. */
  private written(s: string) {
    const turn = this.turn;
    if (!turn || turn.japanese) return s;
    if (hasKana(s)) {
      turn.japanese = true;
      return s;
    }
    return traditional(s);
  }

  /** A skill by the name its owner gave it, not the SDK's. */
  private skillName(ref: string) {
    return this.own.find((s) => s.ref === ref || s.ref === `mine:${ref}`)?.name ?? ref.replace(/^(mine|nook):/, "");
  }

  private stopThinking(turn: Turn) {
    if (turn.thinkingFrom != null && turn.thinkingMs == null) turn.thinkingMs = Math.max(1000, (turn.thinkingLast ?? Date.now()) - turn.thinkingFrom);
  }

  /** the end of what the CLI wrote to stderr: why it stopped, when it does */
  private stderr = "";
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
    turn.costUsd = Object.entries(d.models).reduce((n, [model, v]) => n + (knownCost(model, v.cost) ?? 0), 0);
    for (const [model, v] of Object.entries(d.models)) await recordUsage({ kind: "chat", model, inputTokens: v.in, outputTokens: v.out, costUsd: v.cost });
    if (signedIn) await saveThreadTotals(this.owner.userId!, this.owner.threadId, turn.totals).catch(logFailure("saving the thread's totals"));
  }

  /* -------- driving it -------- */

  /** Run one turn: push the student's message, stream until the result. */
  async send(req: AgentRequest, emit: (e: AgentEvent) => void, signal: AbortSignal): Promise<StoredMessage> {
    try {
      return await this.runTurn(req, emit, signal);
    } catch (e) {
      // a turn that broke off must not leave the session busy: every later message would be refused
      if (this.turn) closeRun(this.turn.runId);
      this.turn = null;
      throw e;
    }
  }

  private async runTurn(req: AgentRequest, emit: (e: AgentEvent) => void, signal: AbortSignal): Promise<StoredMessage> {
    this.lang = req.now.lang ?? "zh-TW";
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
      jobs: [],
      suggestions: [],
      failed: null,
      startedAt: Date.now(),
      firstToken: null,
      cancelled: false,
      finish,
      completed,
    };
    turn.japanese = hasKana(req.message.text);
    this.turn = turn;
    emit({ type: "start", runId, token, threadId: this.owner.threadId, messageId, model: turn.model, ...(this.owner.userId ? {} : { session: signSession(this.sessionId) }) });

    // model and thinking can change between turns of the same session
    if (turn.model !== this.model) {
      await this.q.setModel(turn.model).catch(logFailure(`switching the turn to ${turn.model} (it runs on the previous model)`));
      this.model = turn.model;
    }
    const think = await thinkOn(turn.model, req.think);
    if (think !== this.think) {
      const on = think !== "off";
      await this.q.setMaxThinkingTokens(on ? 8000 : 0, on ? "summarized" : undefined).catch(logFailure(`turning thinking ${on ? "on" : "off"}`));
      // how deep it goes is the effort (models think adaptively and decide the length by it)
      await this.q.applyFlagSettings({ effortLevel: on ? think : /claude/i.test(turn.model) ? "low" : null }).catch(logFailure("setting the effort"));
      this.think = think;
    }

    // the stream ended: signed in, the work goes on (like Cowork, it doesn't need the tab open) and the reply is in
    // the thread when it's done; what needs the page (its tools, questions, approvals) is refused from now on.
    // Stopping is the stop button (/api/agent/stop). Signed out there is no thread to come back to: it stops.
    const onAbort = () => {
      if (this.turn !== turn) return; // over already (it broke off): not the next turn's to stop
      if (this.owner.userId && !turn.cancelled) {
        turn.detached = true;
        closeRun(runId, "學生離開了頁面，這一步要在頁面上做，沒有執行。先做不用頁面的部分（工作區、檔案、資料），回覆裡說哪些等他回來再做。");
        return;
      }
      turn.cancelled = true;
      void this.interrupt();
    };
    signal.addEventListener("abort", onAbort);
    // "/name …" starts a skill (the CLI puts its text in place before the model sees it)
    const own = builtIn(req.message.text);
    const command = own?.id === "compact" || own?.id === "context" ? own.id : undefined;
    turn.command = command;
    const asked = command ? { text: `/${command}${own?.rest ? ` ${own.rest}` : ""}`, also: [], skill: undefined } : readSlash(req.message.text, this.own);
    if (asked.skill) this.stepOut({ id: `skill-${req.message.id}`, name: "Skill", kind: "skill", status: "done", input: { skill: asked.skill }, summary: `/${asked.skill}` });
    await this.ready;
    const images = req.images ?? [];
    const notes = this.notes.splice(0);
    // i18n: keep (the model reads this)
    for (const a of asked.also)
      notes.push(
        asked.skill
          ? `學生同時指定了技能 /${a.name}：用 Skill 工具（skill: "${a.ref}"${a.args ? `, args: ${JSON.stringify(a.args)}` : ""}）載入，兩個一起照做。`
          : `學生在訊息裡提到 /${a.name}，允許你用這個技能（Skill 工具，skill: "${a.ref}"）；照他的意思決定要不要用、什麼時候用。`,
      );
    // documents attached in the chat are in the folder: it reads them with read_material (they may still be reading)
    // i18n: keep (the model reads this)
    if (req.files?.length) {
      // the originals go into the workspace too (附件/…): Read opens a PDF or a picture as it is
      const copied: string[] = [];
      if (this.owner.userId)
        for (const f of req.files) {
          const got = await fileBytes(this.owner.userId, f.id).catch(() => null);
          if (!got) continue;
          const saved = await putWorkspaceFile(this.owner.userId, `附件/${got.file.name}`, got.bytes, { dir: this.dir }).catch(logFailure("copying an attachment into the workspace"));
          if (saved) copied.push(saved.path);
        }
      notes.push(
        `學生在這則訊息附上了資料夾裡的檔案：${req.files.map((f) => `「${f.name}」（id: ${f.id}）`).join("、")}。用 read_material 讀它們辨識好的文字（還在辨識的檔案，read_material 會等它讀完）` +
          (copied.length ? `；原檔也放在你的工作區：${copied.join("、")}（可以用 Read 直接看 PDF 或圖片）` : "") +
          `。整理成講義或筆記時用 save_note／save_pack 存進資料夾，或用 Write 在工作區寫成檔案，學生都能下載。`,
      );
    }
    this.input.push({
      type: "user",
      message: {
        role: "user",
        content:
          images.length || notes.length
            ? [
                ...images.map((im) => ({ type: "image" as const, source: { type: "base64" as const, media_type: im.mediaType, data: im.data } })),
                { type: "text" as const, text: asked.text },
                // after the student's own words, so a slash command still leads the message
                ...(notes.length ? [{ type: "text" as const, text: `<notes>\n${notes.join("\n")}\n</notes>` }] : []),
              ]
            : asked.text,
      },
      parent_tool_use_id: null,
      uuid: req.message.id as `${string}-${string}-${string}-${string}-${string}`,
      origin: { kind: "human" },
    } as SDKUserMessage);

    await completed;
    signal.removeEventListener("abort", onAbort);
    this.stopThinking(turn);
    if (turn.command === "context" && !turn.failed && !turn.cancelled) {
      const use = await this.q.getContextUsage({ detail: "summary" }).catch(logFailure("reading how full the conversation is"));
      if (use) {
        const n = (x: number) => x.toLocaleString("en");
        turn.text = apiMessage(this.lang, "agent.contextUse", { used: n(use.totalTokens), max: n(use.maxTokens), pct: String(Math.round(use.percentage)) });
        emit({ type: "text", delta: turn.text });
      } else turn.failed = explainFailure("network", this.lang);
    }
    // what the companion wrote in the workspace lasts (Postgres), and each new or changed file is a card to download
    if (this.owner.userId) {
      const r = await syncBack(this.owner.userId, this.dir, { restored: this.restored }).catch((e) => (logFailure("saving the companion's workspace", "error")(e), null));
      for (const p of worthShowing(r?.saved ?? [])) this.addArtifact({ kind: "file", id: `file:${p}`, title: p.split("/").pop() ?? p, path: p });
    }
    // sent back once and still nothing behind the words: the student is told, whatever the model says
    if (turn.takenBack && !turn.cancelled && !turn.failed) {
      if (!turn.text.trim() && !(await this.claimed(turn, turn.takenBack))) {
        turn.text = turn.takenBack; // it did the work and added nothing: what it said is true now
        emit({ type: "text", delta: turn.text });
      } else if (!turn.text.trim() || (await this.claimed(turn, turn.text))) {
        const note = `${turn.text.trim() ? "\n\n" : ""}${apiMessage(this.lang, "agent.nothingDone")}`;
        turn.text += note;
        emit({ type: "text", delta: note });
      }
    }
    // pushed on and still stopped halfway: never shown as if it were done
    if (turn.sentOn && turn.unfinished && !turn.cancelled && !turn.failed) {
      const note = `${turn.text.trim() ? "\n\n" : ""}${apiMessage(this.lang, "agent.unfinished")}`;
      turn.text += note;
      emit({ type: "text", delta: note });
    }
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
    if (this.owner.userId && turn.costUsd) await addCost(this.owner.userId, turn.costUsd).catch(logFailure("recording a turn's cost", "error"));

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
        ...(turn.jobs.length ? { jobs: turn.jobs } : {}),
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

  /**
   * Tell the session something without asking for a reply (a nudge it gave, a local command). It rides along with the
   * next message the student sends. It is not pushed as a message of its own: a message that asks for no reply still
   * yields a result of its own, and that result is indistinguishable from the real turn's, so the real reply could be
   * cut short (an empty answer) whenever the two raced.
   */
  append(text: string) {
    this.notes.push(text);
  }

  /** The stop button: end the turn that is running (also one that went on after its page left). */
  stop(): boolean {
    const turn = this.turn;
    if (!turn) return false;
    turn.cancelled = true;
    void this.interrupt();
    return true;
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

const fixedAtOpen = (model: string, think: ThinkLevel) => JSON.stringify([sizeEnv(model), thinkEnv(model, think === "off")]);

/** The live session for a thread, opening (or resuming) one when needed. */
export async function getSession(
  owner: Owner,
  opts: { sessionId: string | null; model: string; permission: PermissionPref; share: Set<ShareId>; think?: ThinkLevel; history?: { role: string; text: string }[] },
) {
  const key = keyOf(owner);
  const have = live.get(key);
  const skills = skillsVersion(owner.userId);
  const think = await thinkOn(opts.model, opts.think);
  // another size of model, or thinking switched off or on again, needs a new session (it resumes from the store)
  if (have && !have.closed && !have.busy && have.opened !== fixedAtOpen(opts.model, think)) {
    opts = { ...opts, sessionId: opts.sessionId ?? have.sessionId };
    have.close();
  }
  // a change to the person's skills restarts the session (it resumes from the store), except in the middle of a turn
  if (have && !have.closed && have.credsId === creds().id && (have.skillsVersion === skills || have.busy)) return have;
  if (have && !have.closed) have.close();
  // make room: close the longest-idle sessions that are not in a turn
  const idle = [...live.values()].filter((s) => !s.busy).sort((a, b) => a.lastUsed - b.lastUsed);
  while (live.size >= MAX_LIVE && idle.length) idle.shift()!.close();
  await discover(); // the fast model and fallbacks are picked from the gateway's list
  // known without asking the model (env, Anthropic's API, or a failure already seen); "maybe" offers it next to search_web
  const providerSearch = providerWebSearch(opts.model) !== false;
  const mine = owner.userId ? await materializeSkills(owner.userId, workspaceDir({ userId: owner.userId, key })).catch((e) => (logFailure("writing out the person's skills")(e), null)) : null;
  if (live.get(key) && !live.get(key)!.closed && live.get(key)!.credsId === creds().id) return live.get(key)!;
  const s = new LiveSession(owner, {
    mine,
    skillsVersion: skills,
    think,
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

/** Close every open session of a person (their account is going). */
export const closeSessionsOf = (userId: string) => {
  for (const s of [...live.values()]) if (s.owner.userId === userId) s.close();
};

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

/** The files of a turn that get a card. A build leaves many (parts, page pictures, scripts): then only the finished documents. */
export function worthShowing(saved: string[]): string[] {
  const mine = saved.filter((p) => !p.startsWith("附件/"));
  if (mine.length <= 4) return mine;
  const documents = mine.filter((p) => /\.(pdf|docx|pptx|xlsx|goodnotes|zip)$/i.test(p));
  return (documents.length ? documents : mine).slice(0, 6);
}

/** The SDK's file tools, on in the companion's workspace only. */
const FILE_TOOLS = ["Read", "Write", "Edit", "Glob", "Grep"];

/** What the companion may still do in 只給建議 (plan mode): look, read, search, think, ask. Nothing that changes anything. */
const PLAN_SAFE = new Set([
  "Read",
  "Glob",
  "Grep",
  "WebFetch",
  "WebSearch",
  "AskUserQuestion",
  "Agent",
  "Task",
  "Skill",
  "TaskCreate",
  "TaskUpdate",
  "TaskList",
  "TodoWrite",
  "ExitPlanMode",
  ...PAGE_TOOL_NAMES.filter((n) => "reads" in PAGE_TOOLS[n]).map((n) => N + n),
  ...["recall", "get_plan", "list_materials", "read_material", "search_materials", "search_web"].map((n) => N + n),
]);
export const planSafe = (tool: string) => PLAN_SAFE.has(tool);

/**
 * Why a file tool call is refused, or null when it stays in the workspace. Paths are checked after symlinks; a
 * Glob or Grep pattern can't climb out with "..".
 */
export async function fileGuard(dir: string, input: { tool_name: string; tool_input: Record<string, unknown> }, opts: { readOnly?: string | null } = {}): Promise<string | null> {
  const t = input.tool_input ?? {};
  const write = input.tool_name === "Write" || input.tool_name === "Edit";
  const paths = [t.file_path, t.path, t.notebook_path].filter((x): x is string => typeof x === "string" && x.length > 0);
  for (const p of paths) {
    if (await insideWorkspace(dir, p, { write: write && p === t.file_path })) continue;
    // a skill's own files (its references, examples): readable, never writable
    if (!write && opts.readOnly && path.isAbsolute(p) && (await insideWorkspace(opts.readOnly, p))) continue;
    return `只能讀寫你的工作區裡的檔案（${p} 不在裡面，或在 .claude/ 底下）。你的工作區是 ${dir}，用這個開頭的路徑，或直接寫相對路徑；不確定檔案在哪就用 Glob 找。`;
  }
  const pattern = typeof t.pattern === "string" && (input.tool_name === "Glob" || input.tool_name === "Grep") ? t.pattern : "";
  if (input.tool_name === "Glob" && (pattern.startsWith("/") || pattern.split("/").includes(".."))) return "Glob 只在工作區裡找（不能用絕對路徑或 ..）。";
  if ((write || input.tool_name === "Read") && paths.length === 0) return "要給檔案路徑。";
  return null;
}
