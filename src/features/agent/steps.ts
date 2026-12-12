import type { Step } from "@/lib/agent/protocol";

/** How each of the companion's steps reads in the timeline. */

export const AGENT_LABEL_UI: Record<string, string> = { planner: "規劃師", tutor: "家教", curator: "記憶整理" };

const VERB: Record<string, string> = {
  get_today: "看今天",
  get_tasks: "查任務",
  get_sessions: "看專注紀錄",
  get_exams: "看考試",
  get_subjects: "看科目",
  get_room: "看房間",
  add_tasks: "新增任務",
  update_task: "改任務",
  complete_task: "勾掉任務",
  reschedule: "改日期",
  start_focus: "開始專注",
  pause_timer: "暫停計時",
  set_soundscape: "換音景",
  set_scene: "換場景",
  add_exam: "新增考試",
  set_alarm: "設提醒",
  pin_note: "釘一句話",
  remember: "記住",
  forget: "忘掉",
  recall: "回想",
  get_plan: "看計畫",
  save_plan: "排計畫",
  mark_plan_progress: "記進度",
  set_followup: "記下要回頭問",
  search_web: "上網搜尋",
  WebSearch: "上網搜尋",
  WebFetch: "讀網頁",
  Skill: "用技能",
  Agent: "交給助手",
  TaskCreate: "列清單",
  TaskUpdate: "更新清單",
  TaskList: "看清單",
};

export const stepVerb = (s: Step) => VERB[s.name] ?? s.name;

export function stepIcon(s: Step): "write" | "run" | "tool" | "read" | "think" | "search" | "globe" {
  if (s.kind === "subagent") return "think";
  if (s.name.startsWith("get_") || s.name === "recall") return "read";
  if (s.name === "search_web" || s.name === "WebSearch") return "search";
  if (s.name === "WebFetch") return "globe";
  if (s.name === "start_focus" || s.name === "pause_timer") return "run";
  if (["remember", "forget", "save_plan", "mark_plan_progress", "set_followup"].includes(s.name)) return "think";
  if (["add_tasks", "update_task", "complete_task", "reschedule", "add_exam", "pin_note", "set_alarm"].includes(s.name)) return "write";
  return "tool";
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
  switch (s.name) {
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
