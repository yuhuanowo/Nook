/** "還有 3 天 4 小時" / "還有 5 小時 20 分" / "還有 12 分" / "已結束". */
export function formatCountdown(at: number, now: number): string {
  const diff = at - now;
  if (diff <= 0) return "已結束";
  const mins = Math.floor(diff / 60_000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `還有 ${d} 天${h ? ` ${h} 小時` : ""}`;
  if (h > 0) return `還有 ${h} 小時${m ? ` ${m} 分` : ""}`;
  return `還有 ${Math.max(1, m)} 分`;
}

/** epoch ms -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
