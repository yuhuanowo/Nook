import { z } from "zod";

/*
 * The companion's tools that run on the page (the student's data lives in the
 * browser: Dexie and the stores). The server describes them to the model; each
 * call is sent to the page over the run's stream, the page runs it and posts
 * back what really happened. Both ends validate with these same schemas.
 */

export const SOUND_IDS = ["rain", "thunder", "fire", "waves", "wind", "stream", "birds", "crickets", "cafe", "keyboard", "pages", "white", "pink", "brown"] as const;

export const SCENE_IDS = [
  "rainy-window",
  "sakura-river",
  "mountain-dusk",
  "red-cliffs",
  "dusk-city",
  "night-highway",
  "river-morning",
  "sakura-cat",
  "spring-skytree",
  "oarai-lighthouse",
  "koi-pond",
  "stadium-path",
  "maple-egret",
  "snow-deer",
] as const;

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("YYYY-MM-DD");
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

/** What the student lets the companion look at. Acting is always allowed (and undoable). */
export const SHARE_IDS = ["tasks", "exams", "sessions", "room"] as const;
export type ShareId = (typeof SHARE_IDS)[number];

export interface PageToolSpec {
  description: string;
  input: z.ZodRawShape;
  /** a read tool, only offered when the student shares this */
  reads?: ShareId;
}

export const PAGE_TOOLS = {
  // ---- read ----
  get_today: {
    description: "今天的狀況：任務（含 id、完成與否、番茄數）、計時器、今天專注的分鐘數、連續天數。",
    input: {},
    reads: "tasks",
  },
  get_tasks: {
    description: "查任務。from/to 是日期範圍（YYYY-MM-DD）；backlog 為 true 時查沒排日期的待辦。可用科目名稱過濾。",
    input: { from: day.optional(), to: day.optional(), subject: z.string().max(40).optional(), backlog: z.boolean().optional() },
    reads: "tasks",
  },
  get_sessions: {
    description: "查專注紀錄：每天、每科的分鐘數，以及專注完寫下的筆記。",
    input: { from: day, to: day },
    reads: "sessions",
  },
  get_exams: { description: "接下來的考試（名稱、日期、還有幾天、科目）。", input: {}, reads: "exams" },
  get_subjects: { description: "學生的科目清單（id、名稱）。", input: {}, reads: "tasks" },
  get_room: { description: "房間現在的樣子：場景、音景、正在看的頁面、計時器設定。", input: {}, reads: "room" },
  // ---- act ----
  add_tasks: {
    description: "新增任務。day 不給就是今天；給 null 放進待辦。estimate 是番茄數（1 個 = 25 分鐘）。回傳新任務的 id。",
    input: {
      tasks: z
        .array(z.object({ title: z.string().min(1).max(120), estimate: z.number().int().min(1).max(8).optional(), day: day.nullable().optional(), subject: z.string().max(40).optional() }))
        .min(1)
        .max(12),
    },
  },
  update_task: {
    description: "改一項任務：標題、番茄數、日期（null = 移到待辦）、科目。",
    input: {
      id: z.string(),
      title: z.string().min(1).max(120).optional(),
      estimate: z.number().int().min(1).max(8).optional(),
      day: day.nullable().optional(),
      subject: z.string().max(40).nullable().optional(),
    },
  },
  complete_task: { description: "把任務勾成完成（用 id；沒有 id 時用標題找今天的）。", input: { id: z.string().optional(), title: z.string().max(120).optional() } },
  reschedule: { description: "把幾項任務移到某一天（null = 待辦）。", input: { ids: z.array(z.string()).min(1).max(30), day: day.nullable() } },
  start_focus: {
    description: "切到專注頁並開始番茄鐘。可指定這一段的分鐘數和要做的任務 id。",
    input: { minutes: z.number().int().min(5).max(120).optional(), taskId: z.string().optional() },
  },
  pause_timer: { description: "暫停計時器。", input: {} },
  set_soundscape: {
    description: `設定背景音景（取代目前的組合）。值是 0 到 1 的音量。可用：${SOUND_IDS.join(", ")}。`,
    input: { sounds: z.partialRecord(z.enum(SOUND_IDS), z.number().min(0).max(1)) },
  },
  set_scene: { description: "換場景：內建場景的 id，或學生自己的場景（id 或他取的名字，見 get_room 的 customScenes）。", input: { sceneId: z.union([z.enum(SCENE_IDS), z.string().min(1).max(80)]) } },
  add_exam: { description: "新增考試。", input: { name: z.string().min(1).max(80), day, time: hhmm.optional(), subject: z.string().max(40).optional() } },
  set_alarm: { description: "設一個提醒（今天或明天的 HH:MM，只響一次）。", input: { time: hhmm, label: z.string().min(1).max(60) } },
  pin_note: { description: "把一句話釘在畫面上（例如今天的目標）。", input: { text: z.string().min(1).max(80) } },
  add_flashcards: {
    description: "把單字卡加進學生的「單字卡」小工具（正面：詞、公式、問題；背面：意思、答案）。重複的正面會略過。沒有單字卡小工具時會放一個到主畫面。",
    input: {
      cards: z
        .array(z.object({ front: z.string().min(1).max(120), back: z.string().min(1).max(300) }))
        .min(1)
        .max(60),
    },
  },
} satisfies Record<string, PageToolSpec>;

export type PageToolName = keyof typeof PAGE_TOOLS;
export const PAGE_TOOL_NAMES = Object.keys(PAGE_TOOLS) as PageToolName[];
export const isPageTool = (name: string): name is PageToolName => name in PAGE_TOOLS;

/** How to take an action back. Runs on the page, without the model. */
export type Undo =
  | { kind: "delete_tasks"; ids: string[] }
  | { kind: "restore_tasks"; rows: { id: string; patch: Record<string, unknown> }[] }
  | { kind: "delete_exam"; id: string }
  | { kind: "timer"; was: { phase: string; status: string; minutes?: number; mode?: string } }
  | { kind: "soundscape"; mix: Record<string, number> }
  | { kind: "scene"; sceneId: string }
  | { kind: "remove_alarm"; id: string }
  | { kind: "remove_pin"; id: string }
  | { kind: "flashcards"; key: string; before: unknown; created: boolean };

/** What the page answers for one tool call. */
export interface PageResult {
  ok: boolean;
  /** what the model sees */
  result?: unknown;
  error?: string;
  /** one short line for the student ("加了 2 項任務") */
  summary?: string;
  undo?: Undo;
}

export const PageResultSchema = z.object({
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: z.string().max(500).optional(),
  summary: z.string().max(200).optional(),
  undo: z.record(z.string(), z.unknown()).optional(),
});
