import type { Phase } from "@/features/timer/store";
import { currentLocale, tr } from "@/i18n/translator";

/** a phase's name in the room's language ("專注", "Short break"…) */
export const phaseLabel = (p: Phase) => tr("room")(`phase.${p}`);
/** Read-only view kept for old callers: PHASE_LABEL.focus is the name in the current language. */
export const PHASE_LABEL: Record<Phase, string> = {
  get focus() {
    return phaseLabel("focus");
  },
  get short() {
    return phaseLabel("short");
  },
  get long() {
    return phaseLabel("long");
  },
};

/** Greeting above the clock — by hour, and by what the timer is doing. */
export function greeting(hour: number, state: "idle" | "focus" | "break") {
  const t = tr("room");
  if (state === "focus") return t(`greet.focus${(hour % 3) as 0 | 1 | 2}`);
  if (state === "break") return t(`greet.break${(hour % 3) as 0 | 1 | 2}`);
  if (hour < 5) return t("greet.night");
  if (hour < 11) return t("greet.morning");
  if (hour < 14) return t("greet.noon");
  if (hour < 18) return t("greet.afternoon");
  if (hour < 22) return t("greet.evening");
  return t("greet.late");
}

const QUOTE_COUNT = 7;
/** the n-th short line of encouragement (wraps around) */
export const quote = (n: number) => tr("room")(`quotes.q${(((n % QUOTE_COUNT) + QUOTE_COUNT) % QUOTE_COUNT) as 0 | 1 | 2 | 3 | 4 | 5 | 6}`);
/** kept for callers that count them */
export const QUOTES = { length: QUOTE_COUNT };

export const quoteOfDay = (d = new Date()) => quote(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate());

export function formatClock(d: Date, hour12: boolean) {
  const m = String(d.getMinutes()).padStart(2, "0");
  if (!hour12) return { time: `${d.getHours()}:${m}`, ampm: "" };
  const h = d.getHours() % 12 || 12;
  return { time: `${h}:${m}`, ampm: d.getHours() < 12 ? "AM" : "PM" };
}

export const hhmm = (t: number, hour12: boolean) => new Date(t).toLocaleTimeString(currentLocale(), { hour: "numeric", minute: "2-digit", hour12 });
