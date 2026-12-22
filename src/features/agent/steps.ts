import type { Step } from "@/lib/agent/protocol";
import {
  AlarmClock,
  Armchair,
  AudioLines,
  BookOpen,
  BookMarked,
  Bookmark,
  Brain,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  CircleStop,
  CircleX,
  ClipboardCheck,
  Eraser,
  FilePen,
  FileSearch,
  FileText,
  Flag,
  FolderOpen,
  FolderSearch,
  Globe,
  GraduationCap,
  History,
  Hourglass,
  Image,
  Layers,
  Link2,
  Library,
  ListChecks,
  ListPlus,
  ListTodo,
  Map as MapIcon,
  MessageCircleQuestion,
  NotebookPen,
  Pause,
  PencilLine,
  Pin,
  Route,
  Search,
  Shapes,
  SquareTerminal,
  Timer,
  Users,
  Wand2,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** How each of the companion's steps reads in the timeline. Words come from the `companion` catalogue: pass its translator in. */

/** The translator a step label needs (next-intl's `t` for the `companion` namespace, cast once at the call site). */
export type StepT = (key: string, values?: Record<string, string | number>) => string;

const AGENT_LABEL_IDS = ["planner", "tutor", "curator", "reader"] as const;

type Glyph = LucideIcon;
type Kind = "write" | "run" | "tool" | "read" | "think" | "search" | "globe";

const TOOLS: Record<string, { icon: Glyph; kind: Kind }> = {
  // the page
  get_today: { icon: CalendarDays, kind: "read" },
  get_tasks: { icon: ListChecks, kind: "read" },
  get_sessions: { icon: History, kind: "read" },
  get_exams: { icon: GraduationCap, kind: "read" },
  get_subjects: { icon: Shapes, kind: "read" },
  get_room: { icon: Armchair, kind: "read" },
  add_tasks: { icon: ListPlus, kind: "write" },
  update_task: { icon: PencilLine, kind: "write" },
  complete_task: { icon: CircleCheck, kind: "write" },
  reschedule: { icon: CalendarClock, kind: "write" },
  start_focus: { icon: Timer, kind: "run" },
  pause_timer: { icon: Pause, kind: "run" },
  set_soundscape: { icon: AudioLines, kind: "run" },
  set_scene: { icon: Image, kind: "run" },
  add_exam: { icon: GraduationCap, kind: "write" },
  set_alarm: { icon: AlarmClock, kind: "write" },
  pin_note: { icon: Pin, kind: "write" },
  // memory and plans
  remember: { icon: Bookmark, kind: "think" },
  forget: { icon: Eraser, kind: "think" },
  recall: { icon: Brain, kind: "read" },
  get_plan: { icon: MapIcon, kind: "read" },
  save_plan: { icon: Route, kind: "think" },
  mark_plan_progress: { icon: Flag, kind: "think" },
  set_followup: { icon: MessageCircleQuestion, kind: "think" },
  // study materials
  list_materials: { icon: FolderOpen, kind: "read" },
  read_material: { icon: BookOpen, kind: "read" },
  search_materials: { icon: FileSearch, kind: "search" },
  // what the student keeps
  save_note: { icon: NotebookPen, kind: "write" },
  save_pack: { icon: BookMarked, kind: "write" },
  make_quiz: { icon: ClipboardCheck, kind: "write" },
  list_study_items: { icon: Library, kind: "read" },
  read_study_item: { icon: BookOpen, kind: "read" },
  get_mistakes: { icon: CircleX, kind: "read" },
  add_flashcards: { icon: Layers, kind: "write" },
  start_study_job: { icon: Hourglass, kind: "run" },
  save_source: { icon: Link2, kind: "write" },
  list_sources: { icon: Link2, kind: "read" },
  read_source: { icon: Globe, kind: "read" },
  // the web
  search_web: { icon: Search, kind: "search" },
  WebSearch: { icon: Search, kind: "search" },
  WebFetch: { icon: Globe, kind: "globe" },
  // Agent SDK built-ins
  Skill: { icon: Wand2, kind: "tool" },
  Agent: { icon: Users, kind: "think" },
  Task: { icon: Users, kind: "think" },
  TaskCreate: { icon: ListTodo, kind: "think" },
  TaskUpdate: { icon: ListTodo, kind: "think" },
  TaskList: { icon: ListTodo, kind: "read" },
  TaskGet: { icon: ListTodo, kind: "read" },
  TaskStop: { icon: CircleStop, kind: "run" },
  TaskOutput: { icon: Users, kind: "read" },
  TodoWrite: { icon: ListTodo, kind: "think" },
  AskUserQuestion: { icon: MessageCircleQuestion, kind: "think" },
  ExitPlanMode: { icon: Route, kind: "think" },
  Read: { icon: FileText, kind: "read" },
  Write: { icon: FilePen, kind: "write" },
  Edit: { icon: FilePen, kind: "write" },
  MultiEdit: { icon: FilePen, kind: "write" },
  NotebookEdit: { icon: FilePen, kind: "write" },
  Glob: { icon: FolderSearch, kind: "search" },
  Grep: { icon: FileSearch, kind: "search" },
  bash: { icon: SquareTerminal, kind: "run" },
  run_code: { icon: SquareTerminal, kind: "run" },
  make_docx: { icon: FileText, kind: "write" },
  make_pdf: { icon: FileText, kind: "write" },
  make_pptx: { icon: FileText, kind: "write" },
  make_xlsx: { icon: FileText, kind: "write" },
  Bash: { icon: SquareTerminal, kind: "run" },
  BashOutput: { icon: SquareTerminal, kind: "read" },
  KillShell: { icon: CircleStop, kind: "run" },
  KillBash: { icon: CircleStop, kind: "run" },
  ListMcpResources: { icon: FolderOpen, kind: "read" },
  ListMcpResourcesTool: { icon: FolderOpen, kind: "read" },
  ReadMcpResource: { icon: BookOpen, kind: "read" },
  ReadMcpResourceTool: { icon: BookOpen, kind: "read" },
  ToolSearch: { icon: Wrench, kind: "search" },
  Monitor: { icon: Hourglass, kind: "run" },
};

const FALLBACK = { icon: Wrench, kind: "tool" as Kind };

/** "mcp__nook__get_tasks" → "get_tasks": the server prefix is plumbing, not the tool's name. */
export const toolName = (name: string) => name.replace(/^mcp__.+?__/, "");

/** The tool's id when it is one we name; anything else (a new SDK tool) falls back to the generic entry. */
const knownId = (s: Step) => {
  const id = toolName(s.name);
  return Object.hasOwn(TOOLS, id) ? id : "fallback";
};
const tool = (s: Step) => TOOLS[toolName(s.name)] ?? FALLBACK;

/** The row title, past tense: "Read a web page", "Saved a review pack". */
export const stepVerb = (s: Step, t: StepT) => t(`tools.${knownId(s)}`);
/** The running label's verb: "Reading a web page…". */
export const stepDoing = (s: Step, t: StepT) => t(`doing.${knownId(s)}`);
/** The tool's own icon, for its rounded-square tile. */
export const stepGlyph = (s: Step): Glyph => (s.kind === "subagent" ? Users : tool(s).icon);

export function stepIcon(s: Step): Kind {
  return s.kind === "subagent" ? "think" : tool(s).kind;
}

/** A helper's row word: Planner, Tutor, Memory (or Helper for one we don't know). */
export const agentLabel = (subagentType: string | undefined, t: StepT) => ((AGENT_LABEL_IDS as readonly string[]).includes(subagentType ?? "") ? t(`agents.${subagentType}`) : t("agents.fallback"));

type In = Record<string, unknown>;
const SOUND_IDS = [
  "rain",
  "thunder",
  "fire",
  "waves",
  "wind",
  "stream",
  "birds",
  "crickets",
  "cafe",
  "keyboard",
  "pages",
  "pencil",
  "clock",
  "library",
  "city",
  "train",
  "fan",
  "white",
  "pink",
  "brown",
] as const;
const soundName = (k: string, t: StepT) => ((SOUND_IDS as readonly string[]).includes(k) ? t(`sounds.${k}`) : k);

/** A summary the server stored as a code ("@stepSavedNote?title=…"): the student's language, here. Old rows (plain text) pass through. */
function codeText(s: string | undefined, t: StepT): string | undefined {
  const m = s ? /^@(step[A-Za-z]+)(?:\?([\s\S]*))?$/.exec(s) : null;
  if (!s || !m) return s;
  const v: Record<string, string | number> = {};
  for (const [k, x] of new URLSearchParams(m[2] ?? "")) v[k] = ["count", "from", "to"].includes(k) ? Number(x) : x;
  return t(`step.c.${m[1]}`, v);
}

/** The short summary on the row and the lines inside it. */
export function describeStep(step: Step, t: StepT): { summary?: string; details: string[] } {
  const s = { ...step, summary: codeText(step.summary, t) };
  return describe(s, t);
}

function describe(s: Step, t: StepT): { summary?: string; details: string[] } {
  const a = (s.input ?? {}) as In;
  const sep = t("step.listSep");
  switch (toolName(s.name)) {
    case "add_flashcards": {
      const cards = Array.isArray(a.cards) ? (a.cards as { front?: string; back?: string }[]) : [];
      return { summary: s.summary ?? t("step.cards", { count: cards.length }), details: cards.slice(0, 20).map((c) => `${c.front ?? ""} — ${c.back ?? ""}`) };
    }
    case "add_tasks": {
      const tasks = Array.isArray(a.tasks) ? (a.tasks as { title?: string; estimate?: number; day?: string | null }[]) : [];
      return {
        summary: s.summary ?? t("step.tasks", { count: tasks.length }),
        details: tasks.map((x) => `${x.title ?? ""}${x.estimate ? ` · ${t("step.pomodoros", { count: x.estimate })}` : ""}${x.day ? ` · ${x.day}` : ""}`),
      };
    }
    case "set_soundscape": {
      const on = Object.entries((a.sounds ?? {}) as Record<string, number>).filter(([, v]) => v > 0);
      return { summary: on.map(([k]) => soundName(k, t)).join(sep) || s.summary, details: on.map(([k, v]) => `${soundName(k, t)} ${Math.round(v * 100)}%`) };
    }
    case "save_plan": {
      const days = Array.isArray(a.days) ? (a.days as { day: string; items: { subject: string; minutes: number }[] }[]) : [];
      return {
        summary: s.summary,
        details: days.slice(0, 14).map((d) => t("step.planDay", { day: d.day, items: d.items.map((i) => t("step.planItem", { subject: i.subject, minutes: i.minutes })).join(sep) })),
      };
    }
    case "bash":
      return {
        summary: s.summary,
        details: String(a.command ?? "")
          .split("\n")
          .slice(0, 20),
      };
    case "Skill":
      return { summary: s.summary ?? `/${String(a.skill ?? "")}`, details: [] };
    default:
      return { summary: s.summary, details: [] };
  }
}

/** The one set of timeline words (the companion's turn, a background job): the process row, step states and approvals. */
export function timelineLabels(t: StepT) {
  return {
    stepCount: (n: number) => t("timeline.stepCount", { count: n }),
    process: t("timeline.process"),
    completed: t("timeline.completed"),
    failed: t("timeline.failed"),
    cancelled: t("timeline.cancelled"),
    pending: t("timeline.pending"),
    running: t("timeline.running"),
    error: t("timeline.error"),
    waitingForHost: t("timeline.waitingForHost"),
    toolOutput: (verb: string) => t("timeline.toolOutput", { verb }),
    showDiff: (file: string) => t("timeline.showDiff", { file }),
  };
}
