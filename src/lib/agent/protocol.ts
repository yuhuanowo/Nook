import { z } from "zod";
import { THINK_LEVELS } from "./think";
import { SHARE_IDS, type Undo } from "./tool-specs";

export { SCENE_IDS } from "./tool-specs";

/** The small "now" block every turn carries; everything else the companion looks up with tools. */
export const NowBlock = z.object({
  /** local time, e.g. "2026/12/12 21:14（週六）" */
  now: z.string().max(60),
  /** the student's UTC offset in minutes (for "today" on the server) */
  tz: z.number().int().min(-900).max(900),
  page: z.string().max(20),
  scene: z.string().max(40),
  timer: z.object({ phase: z.string().max(10), status: z.string().max(10), remainingMin: z.number() }),
  /** the room's language: the companion answers in it unless the student writes in another */
  lang: z.enum(["zh-TW", "en"]).optional(),
});
export type NowBlock = z.infer<typeof NowBlock>;

const ChatTurn = z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(6000) });
type ChatTurn = z.infer<typeof ChatTurn>;

/** A picture sent with the latest message (notes, a worksheet, a timetable): resized in the browser first. */
const ChatImage = z.object({
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  /** base64, no data: prefix; ~1 MB at most */
  data: z.string().max(1_400_000),
});

const id = z.string().min(1).max(64);

export const AgentRequest = z.object({
  /** signed in: the server thread (created when missing); signed out: a local id */
  threadId: id,
  message: z.object({ id, text: z.string().max(4000) }),
  /** signed out: the signed session handle the server gave this local thread (to resume its SDK session) */
  session: z.string().max(200).optional(),
  /** a local command the page already ran ("開始專注"): recorded into the session, no model turn */
  local: z.string().max(200).optional(),
  /** signed out only: the local thread so far (signed in, the server has it) */
  history: z.array(ChatTurn).max(30).optional(),
  images: z.array(ChatImage).max(3).optional(),
  /** signed in: documents attached in the chat, already in the student's folder (資料夾) and read there */
  files: z
    .array(z.object({ id, name: z.string().max(200) }))
    .max(5)
    .optional(),
  now: NowBlock,
  /** what the companion may look at */
  share: z.array(z.enum(SHARE_IDS)).max(SHARE_IDS.length),
  /** one of the models the server offers (GET /api/agent/status); the server's default otherwise */
  model: z.string().max(120).optional(),
  /** how much it thinks before answering; "off" is really off */
  think: z.enum(THINK_LEVELS).optional(),
  /** ask = OK big changes first (default); auto = just do it (web still asks); plan = suggest only, change nothing */
  permission: z.enum(["ask", "auto", "plan"]).optional(),
});
export type AgentRequest = z.infer<typeof AgentRequest>;

/** A question the companion asks with the SDK's AskUserQuestion tool (1–4 questions, 2–4 options each). */
export interface AskQuestion {
  question: string;
  header: string;
  options: { label: string; description?: string }[];
  multiSelect: boolean;
}

/** An action that waits for the student's OK (canUseTool): bulk changes, a new plan, reading the web. */
export interface Approval {
  id: string;
  tool: string;
  title: string;
  detail?: string;
  /** "always" is offered (remembered for this conversation) */
  canAlways: boolean;
}

/** The companion's live checklist (the SDK's task list tools). */
export interface Todo {
  id: string;
  subject: string;
  status: "pending" | "in_progress" | "completed";
  activeForm?: string;
}

/** A page the companion read or found (WebFetch / WebSearch), shown as a citation. */
export interface Source {
  id: string;
  name: string;
  href: string;
  domain?: string;
}

/** A model the companion may use, as the status route lists it. */
export interface AgentModel {
  id: string;
  label: string;
  /** shows its reasoning */
  thinking: boolean;
  /** can read pictures */
  images: boolean;
  /** answers in a JSON schema (structured outputs) */
  structured?: boolean;
  /** for grouping and its icon: anthropic, google, openai, qwen… */
  provider?: string;
}

/** own_key: the student's own key failed (offer to switch back to Nook's) */
export type AgentErrorCode = "quota" | "unavailable" | "model" | "failed" | "own_key";

/** A note, study pack or quiz the companion made in a turn (opened, exported, taken from the thread). */
export interface Artifact {
  /** file: a file in the companion's workspace (written or changed this turn), downloaded by its path */
  kind: "note" | "pack" | "quiz" | "file";
  id: string;
  title: string;
  /** quiz: how many questions */
  count?: number;
  /** file: its path in the workspace */
  path?: string;
  subject?: string | null;
}

/** A background job started from a turn. */
export interface JobRef {
  id: string;
  title: string;
  kind: "pack" | "note" | "quiz";
}

/** One thing the companion did (or looked at) in a turn. */
export interface Step {
  id: string;
  name: string;
  /** a subagent run (規劃師、家教、記憶整理) or a skill; tool steps inside a subagent carry its id as `parent` */
  kind?: "tool" | "subagent" | "skill";
  parent?: string;
  status: "running" | "done" | "error" | "cancelled";
  input?: unknown;
  /** one short line ("加了 2 項任務") */
  summary?: string;
  undo?: Undo;
  /** taken back by the student */
  undone?: boolean;
}

export interface TurnStats {
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  firstTokenMs: number | null;
}

/** A moment the observer noticed, shown on a nudge. */
export interface Moment {
  kind: MomentKind;
  /** the chip ("剛專注完 25 分 · 微積分") */
  label: string;
}
export const MOMENT_KINDS = [
  "session_done",
  "break_over",
  "first_open",
  "evening_review",
  "exam_no_plan",
  "streak_risk",
  "followup",
  "plan_task_done",
  "scheduled_review",
  "plan_check",
  "review_due",
] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

/** A suggested action on a nudge: a local command the page can run without the model. */
export interface NudgeAction {
  label: string;
  /** "focus:25", "break:5", "open" … see local-router.ts */
  command: string;
}

/** A message as a thread stores it (server table or the signed-out local thread). */
export interface StoredMessage {
  id: string;
  role: "user" | "assistant" | "nudge" | "local";
  text: string;
  createdAt: number;
  data: {
    thinking?: string;
    thinkingMs?: number;
    steps?: Step[];
    ask?: { id: string; questions: AskQuestion[]; answers?: Record<string, string>; dismissed?: boolean };
    approvals?: (Approval & { decision?: "once" | "always" | "deny" })[];
    todos?: Todo[];
    sources?: Source[];
    artifacts?: Artifact[];
    jobs?: JobRef[];
    suggestions?: string[];
    stats?: TurnStats;
    model?: string;
    costUsd?: number;
    /** the SDK transcript entry this reply ended on (to branch the conversation from here) */
    sdkUuid?: string;
    /** background: the page lost the stream (closed, phone asleep) and the server goes on; the thread has the reply when it's done */
    state?: "complete" | "error" | "cancelled" | "background";
    error?: string;
    errorCode?: AgentErrorCode;
    feedback?: "positive" | "negative";
    moment?: Moment;
    action?: NudgeAction;
    /** pictures sent with a user message (previews; not kept on the server) */
    pics?: number;
    /** documents attached to a user message (in the folder; shown as chips) */
    files?: { id: string; name: string }[];
  };
}

export interface ThreadSummary {
  id: string;
  title: string;
  updatedAt: number;
}

/** Server → browser stream events (SSE `data:` JSON). */
export type AgentEvent =
  /** the turn is open: the page answers tool calls and decisions with this run id + token */
  | { type: "start"; runId: string; token: string; threadId: string; messageId: string; model: string; session?: string }
  | { type: "thinking"; delta: string }
  | { type: "text"; delta: string }
  /** the answer so far said something that isn't so: it is cleared, and the real one follows */
  | { type: "retract" }
  /** a step as the model starts it ("running"), then with its real outcome */
  | { type: "step"; step: Step }
  /** run this page tool and POST the result to /api/agent/tool */
  | { type: "tool_call"; id: string; name: string; input: unknown }
  /** questions to answer (POST /api/agent/decision) */
  | { type: "ask"; id: string; questions: AskQuestion[] }
  /** an action waiting for the student's OK (POST /api/agent/decision) */
  | { type: "approval"; approval: Approval }
  | { type: "todos"; todos: Todo[] }
  | { type: "sources"; sources: Source[] }
  /** something the student keeps, made this turn (a note, a study pack, a quiz) */
  | { type: "artifact"; artifact: Artifact }
  /** a background job this turn started (its progress is polled; it lands in the thread when done) */
  | { type: "job"; job: JobRef }
  /** the gateway failed and is being retried */
  | { type: "retry"; attempt: number; max: number; status?: number }
  | { type: "notice"; text: string }
  | { type: "stats"; stats: TurnStats; costUsd?: number }
  /** the answer is finished (suggestions may still follow) */
  | { type: "complete" }
  | { type: "suggestion"; text: string }
  | { type: "title"; threadId: string; title: string }
  | { type: "error"; message: string; code: AgentErrorCode }
  | { type: "done" };
