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

/** How each of the companion's steps reads in the timeline. */

export const AGENT_LABEL_UI: Record<string, string> = { planner: "規劃師", tutor: "家教", curator: "記憶整理" };

type Glyph = LucideIcon;
type Kind = "write" | "run" | "tool" | "read" | "think" | "search" | "globe";

/**
 * Every tool the companion can use, in Chinese with its own icon: Nook's page and memory tools,
 * the study-material tools, and the Agent SDK's built-ins. A name not listed here (a new SDK
 * tool) still reads as plain Chinese, never as a raw id.
 */
const TOOLS: Record<string, { verb: string; icon: Glyph; kind: Kind }> = {
  // the page
  get_today: { verb: "看今天", icon: CalendarDays, kind: "read" },
  get_tasks: { verb: "查任務", icon: ListChecks, kind: "read" },
  get_sessions: { verb: "看專注紀錄", icon: History, kind: "read" },
  get_exams: { verb: "看考試", icon: GraduationCap, kind: "read" },
  get_subjects: { verb: "看科目", icon: Shapes, kind: "read" },
  get_room: { verb: "看房間", icon: Armchair, kind: "read" },
  add_tasks: { verb: "新增任務", icon: ListPlus, kind: "write" },
  update_task: { verb: "改任務", icon: PencilLine, kind: "write" },
  complete_task: { verb: "勾掉任務", icon: CircleCheck, kind: "write" },
  reschedule: { verb: "改日期", icon: CalendarClock, kind: "write" },
  start_focus: { verb: "開始專注", icon: Timer, kind: "run" },
  pause_timer: { verb: "暫停計時", icon: Pause, kind: "run" },
  set_soundscape: { verb: "換音景", icon: AudioLines, kind: "run" },
  set_scene: { verb: "換場景", icon: Image, kind: "run" },
  add_exam: { verb: "新增考試", icon: GraduationCap, kind: "write" },
  set_alarm: { verb: "設提醒", icon: AlarmClock, kind: "write" },
  pin_note: { verb: "釘一句話", icon: Pin, kind: "write" },
  // memory and plans
  remember: { verb: "記住", icon: Bookmark, kind: "think" },
  forget: { verb: "忘掉", icon: Eraser, kind: "think" },
  recall: { verb: "回想", icon: Brain, kind: "read" },
  get_plan: { verb: "看計畫", icon: MapIcon, kind: "read" },
  save_plan: { verb: "排計畫", icon: Route, kind: "think" },
  mark_plan_progress: { verb: "記進度", icon: Flag, kind: "think" },
  set_followup: { verb: "記下要回頭問", icon: MessageCircleQuestion, kind: "think" },
  // study materials
  list_materials: { verb: "看資料夾", icon: FolderOpen, kind: "read" },
  read_material: { verb: "讀資料", icon: BookOpen, kind: "read" },
  search_materials: { verb: "翻資料", icon: FileSearch, kind: "search" },
  // what the student keeps
  save_note: { verb: "存筆記", icon: NotebookPen, kind: "write" },
  save_pack: { verb: "做複習包", icon: BookMarked, kind: "write" },
  make_quiz: { verb: "出測驗", icon: ClipboardCheck, kind: "write" },
  list_study_items: { verb: "看筆記和測驗", icon: Library, kind: "read" },
  read_study_item: { verb: "讀筆記", icon: BookOpen, kind: "read" },
  get_mistakes: { verb: "看錯題本", icon: CircleX, kind: "read" },
  add_flashcards: { verb: "加單字卡", icon: Layers, kind: "write" },
  start_study_job: { verb: "背景整理", icon: Hourglass, kind: "run" },
  save_source: { verb: "存來源", icon: Link2, kind: "write" },
  list_sources: { verb: "看來源", icon: Link2, kind: "read" },
  read_source: { verb: "讀來源", icon: Globe, kind: "read" },
  // the web
  search_web: { verb: "上網搜尋", icon: Search, kind: "search" },
  WebSearch: { verb: "上網搜尋", icon: Search, kind: "search" },
  WebFetch: { verb: "讀網頁", icon: Globe, kind: "globe" },
  // Agent SDK built-ins
  Skill: { verb: "用技能", icon: Wand2, kind: "tool" },
  Agent: { verb: "交給助手", icon: Users, kind: "think" },
  Task: { verb: "交給助手", icon: Users, kind: "think" },
  TaskCreate: { verb: "列清單", icon: ListTodo, kind: "think" },
  TaskUpdate: { verb: "更新清單", icon: ListTodo, kind: "think" },
  TaskList: { verb: "看清單", icon: ListTodo, kind: "read" },
  TaskGet: { verb: "看清單", icon: ListTodo, kind: "read" },
  TaskStop: { verb: "停下助手", icon: CircleStop, kind: "run" },
  TaskOutput: { verb: "看助手進度", icon: Users, kind: "read" },
  TodoWrite: { verb: "列清單", icon: ListTodo, kind: "think" },
  AskUserQuestion: { verb: "問你", icon: MessageCircleQuestion, kind: "think" },
  ExitPlanMode: { verb: "交出計畫", icon: Route, kind: "think" },
  Read: { verb: "讀檔案", icon: FileText, kind: "read" },
  Write: { verb: "寫檔案", icon: FilePen, kind: "write" },
  Edit: { verb: "改檔案", icon: FilePen, kind: "write" },
  MultiEdit: { verb: "改檔案", icon: FilePen, kind: "write" },
  NotebookEdit: { verb: "改筆記本", icon: FilePen, kind: "write" },
  Glob: { verb: "找檔案", icon: FolderSearch, kind: "search" },
  Grep: { verb: "搜尋內容", icon: FileSearch, kind: "search" },
  Bash: { verb: "執行指令", icon: SquareTerminal, kind: "run" },
  BashOutput: { verb: "看指令結果", icon: SquareTerminal, kind: "read" },
  KillShell: { verb: "停下指令", icon: CircleStop, kind: "run" },
  KillBash: { verb: "停下指令", icon: CircleStop, kind: "run" },
  ListMcpResources: { verb: "看可用資料", icon: FolderOpen, kind: "read" },
  ListMcpResourcesTool: { verb: "看可用資料", icon: FolderOpen, kind: "read" },
  ReadMcpResource: { verb: "讀資料", icon: BookOpen, kind: "read" },
  ReadMcpResourceTool: { verb: "讀資料", icon: BookOpen, kind: "read" },
  ToolSearch: { verb: "找工具", icon: Wrench, kind: "search" },
  Monitor: { verb: "等待結果", icon: Hourglass, kind: "run" },
};

const FALLBACK = { verb: "用工具", icon: Wrench, kind: "tool" as Kind };

/** "mcp__nook__get_tasks" → "get_tasks": the server prefix is plumbing, not the tool's name. */
export const toolName = (name: string) => name.replace(/^mcp__.+?__/, "");

const tool = (s: Step) => TOOLS[toolName(s.name)] ?? FALLBACK;

export const stepVerb = (s: Step) => tool(s).verb;
/** The tool's own icon, for its rounded-square tile. */
export const stepGlyph = (s: Step): Glyph => (s.kind === "subagent" ? Users : tool(s).icon);

export function stepIcon(s: Step): Kind {
  return s.kind === "subagent" ? "think" : tool(s).kind;
}

type In = Record<string, unknown>;
const SOUND: Record<string, string> = {
  rain: "雨",
  thunder: "雷",
  fire: "火",
  waves: "海浪",
  wind: "風",
  stream: "溪流",
  birds: "鳥",
  crickets: "蟲鳴",
  cafe: "咖啡廳",
  keyboard: "鍵盤",
  pages: "翻書",
  white: "白噪音",
  pink: "粉紅噪音",
  brown: "棕噪音",
};

/** The short summary on the row and the lines inside it. */
export function describeStep(s: Step): { summary?: string; details: string[] } {
  const a = (s.input ?? {}) as In;
  switch (toolName(s.name)) {
    case "add_flashcards": {
      const cards = Array.isArray(a.cards) ? (a.cards as { front?: string; back?: string }[]) : [];
      return { summary: s.summary ?? `${cards.length} 張`, details: cards.slice(0, 20).map((c) => `${c.front ?? ""} — ${c.back ?? ""}`) };
    }
    case "add_tasks": {
      const tasks = Array.isArray(a.tasks) ? (a.tasks as { title?: string; estimate?: number; day?: string | null }[]) : [];
      return { summary: s.summary ?? `${tasks.length} 項`, details: tasks.map((t) => `${t.title ?? ""}${t.estimate ? ` · ${t.estimate} 個番茄` : ""}${t.day ? ` · ${t.day}` : ""}`) };
    }
    case "set_soundscape": {
      const on = Object.entries((a.sounds ?? {}) as Record<string, number>).filter(([, v]) => v > 0);
      return { summary: on.map(([k]) => SOUND[k] ?? k).join("、") || s.summary, details: on.map(([k, v]) => `${SOUND[k] ?? k} ${Math.round(v * 100)}%`) };
    }
    case "save_plan": {
      const days = Array.isArray(a.days) ? (a.days as { day: string; items: { subject: string; minutes: number }[] }[]) : [];
      return { summary: s.summary, details: days.slice(0, 14).map((d) => `${d.day}：${d.items.map((i) => `${i.subject} ${i.minutes} 分`).join("、")}`) };
    }
    case "Skill":
      return { summary: s.summary ?? `/${String(a.skill ?? "")}`, details: [] };
    default:
      return { summary: s.summary, details: s.status === "error" && s.summary ? [] : [] };
  }
}

/** The one set of timeline words (the companion's turn, a background job): the process row, step states and approvals. */
export const TIMELINE_LABELS = {
  stepCount: (n: number) => `${n} 步`,
  process: "過程",
  completed: "完成",
  failed: "失敗",
  cancelled: "取消",
  pending: "等待中",
  running: "進行中",
  error: "失敗",
  waitingForHost: "等你決定",
  toolOutput: (verb: string) => `${verb} 的結果`,
  showDiff: (file: string) => `看 ${file} 的變動`,
};

/** "讀一個網頁" asked three times at once: "讀這幾個網頁". Titles that carry their own count ("一次加 3 項任務") are left as they are. */
const MANY: Record<string, string> = {
  讀一個網頁: "讀這幾個網頁",
  上網搜尋: "上網搜尋這幾次",
  把網頁存成資料來源: "把這幾個網頁存成資料來源",
};
export const manyTitle = (title: string) => MANY[title] ?? title;
