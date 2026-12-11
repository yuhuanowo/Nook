import type { Phase } from "@/features/timer/store";

export const PHASE_LABEL: Record<Phase, string> = { focus: "專注", short: "短休息", long: "長休息" };

/** Greeting above the clock — by hour, and by what the timer is doing. */
export function greeting(hour: number, state: "idle" | "focus" | "break") {
  if (state === "focus") return pick(hour, ["還在專注中，加油", "專心中，別理手機", "這段讀完再說"]);
  if (state === "break") return pick(hour, ["休息一下，喝口水", "起來伸個懶腰吧", "讓眼睛看看遠方"]);
  if (hour < 5) return "夜深了，讀完這段就去睡吧";
  if (hour < 11) return "早安，準備好就開始";
  if (hour < 14) return "午安，吃飽了嗎？";
  if (hour < 18) return "下午好，還撐得住嗎？";
  if (hour < 22) return "晚上好，今晚讀什麼？";
  return "這麼晚還在讀，辛苦了";
}

export const QUOTES = [
  "慢慢來，比較快。",
  "今天只要比昨天多讀一頁。",
  "先開始，專心會自己跟上。",
  "累了就休息，不是放棄。",
  "把手機放遠一點。",
  "一次只做一件事。",
  "讀不完沒關係，讀進去比較重要。",
];

export const quoteOfDay = (d = new Date()) => QUOTES[(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) % QUOTES.length];

function pick(seed: number, list: string[]) {
  return list[seed % list.length];
}

export function formatClock(d: Date, hour12: boolean) {
  const m = String(d.getMinutes()).padStart(2, "0");
  if (!hour12) return { time: `${d.getHours()}:${m}`, ampm: "" };
  const h = d.getHours() % 12 || 12;
  return { time: `${h}:${m}`, ampm: d.getHours() < 12 ? "AM" : "PM" };
}

export const hhmm = (t: number, hour12: boolean) =>
  new Date(t).toLocaleTimeString("zh-TW", { hour: "numeric", minute: "2-digit", hour12 });
