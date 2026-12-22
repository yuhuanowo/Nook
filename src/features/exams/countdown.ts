import { tr } from "@/i18n/translator";

/** "3 days 4 h left" / "5 h 20 min left" / "12 min left" / "Ended" (in the room's language; "還有 3 天 4 小時" etc. in Chinese). */
export function formatCountdown(at: number, now: number): string {
  const t = tr("exams");
  const diff = at - now;
  if (diff <= 0) return t("countdown.ended");
  const mins = Math.floor(diff / 60_000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return h ? t("countdown.daysHours", { d, h }) : t("countdown.days", { d });
  if (h > 0) return m ? t("countdown.hoursMinutes", { h, m }) : t("countdown.hours", { h });
  return t("countdown.minutes", { m: Math.max(1, m) });
}

/** epoch ms -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
