import { z } from "zod";

/** What the browser tells the companion about right now (data stays local-first). */
export const StudyContext = z.object({
  now: z.string().max(40),
  scene: z.string().max(40),
  timer: z.object({ phase: z.string().max(10), status: z.string().max(10), remainingMin: z.number() }),
  focusMinutesToday: z.number(),
  streakDays: z.number(),
  tasks: z.array(z.object({ title: z.string().max(120), done: z.boolean(), estimate: z.number(), pomodorosDone: z.number(), subject: z.string().max(40).nullable() })).max(40),
  exams: z.array(z.object({ name: z.string().max(80), inDays: z.number() })).max(10),
  sounds: z.array(z.string().max(20)).max(14),
  /** what the student wrote after recent focus sessions (newest first) */
  notes: z.array(z.object({ task: z.string().max(120).nullable(), note: z.string().max(200), ago: z.string().max(20) })).max(6).optional(),
});
export type StudyContext = z.infer<typeof StudyContext>;

export const ChatTurn = z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) });

/** A picture sent with the latest message (notes, a worksheet, a timetable): resized in the browser first. */
export const ChatImage = z.object({
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  /** base64, no data: prefix; ~1 MB at most */
  data: z.string().max(1_400_000),
});

export const AgentRequest = z.object({
  messages: z.array(ChatTurn).min(1).max(20),
  images: z.array(ChatImage).max(3).optional(),
  context: StudyContext,
});
export type AgentRequest = z.infer<typeof AgentRequest>;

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
export const SOUND_IDS = ["rain", "thunder", "fire", "waves", "wind", "stream", "birds", "crickets", "cafe", "keyboard", "pages", "white", "pink", "brown"] as const;

/** Side effects the companion may ask the page to perform. Validated on both ends. */
export const ClientAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add_tasks"), tasks: z.array(z.object({ title: z.string().min(1).max(120), estimate: z.number().int().min(1).max(8) })).min(1).max(10) }),
  z.object({ type: z.literal("complete_task"), title: z.string().min(1).max(120) }),
  z.object({ type: z.literal("start_focus"), minutes: z.number().int().min(5).max(120).optional() }),
  z.object({ type: z.literal("set_soundscape"), sounds: z.partialRecord(z.enum(SOUND_IDS), z.number().min(0).max(1)) }),
  z.object({ type: z.literal("set_scene"), sceneId: z.enum(SCENE_IDS) }),
]);
export type ClientAction = z.infer<typeof ClientAction>;

/** Server → browser stream events (SSE `data:` JSON). */
export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "action"; action: ClientAction }
  | { type: "error"; message: string }
  | { type: "done" };
