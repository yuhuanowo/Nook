/**
 * Just enough iCalendar (RFC 5545) for Nook's events: one VEVENT per object,
 * all-day (DATE) or timed (UTC, or a TZID we convert), SUMMARY, DESCRIPTION,
 * LAST-MODIFIED and our own X-NOOK-ID so a round trip finds its row again.
 */

export interface CalEvent {
  uid: string;
  summary: string;
  description?: string;
  allDay: boolean;
  /** all-day: "YYYY-MM-DD"; timed: epoch ms */
  start: string | number;
  /** all-day: the day after the last day (exclusive, as iCalendar does); timed: epoch ms */
  end: string | number;
  lastModified?: number;
  /** "exams:<id>" / "tasks:<id>" when Nook made it */
  nookId?: string;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const unesc = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\([\\;,])/g, "$1");

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const utcStamp = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
};
const dateValue = (day: string) => day.replaceAll("-", "");

/** Fold long lines at 75 octets (approximately: 73 chars keeps CJK well under). */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    out.push(rest.slice(0, 73));
    rest = " " + rest.slice(73);
  }
  out.push(rest);
  return out.join("\r\n");
}

export function toICS(ev: CalEvent, now = Date.now()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nook//Study Room//ZH-TW",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${ev.uid}`,
    `DTSTAMP:${utcStamp(now)}`,
    `LAST-MODIFIED:${utcStamp(ev.lastModified ?? now)}`,
    ev.allDay ? `DTSTART;VALUE=DATE:${dateValue(String(ev.start))}` : `DTSTART:${utcStamp(Number(ev.start))}`,
    ev.allDay ? `DTEND;VALUE=DATE:${dateValue(String(ev.end))}` : `DTEND:${utcStamp(Number(ev.end))}`,
    `SUMMARY:${esc(ev.summary)}`,
    ...(ev.description ? [`DESCRIPTION:${esc(ev.description)}`] : []),
    ...(ev.nookId ? [`X-NOOK-ID:${ev.nookId}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Offset (ms) of a time zone at a given instant, from Intl (no tz database needed). */
function tzOffset(tz: string, at: number) {
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const p = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
  } catch {
    return 0;
  }
}

/** A DTSTART/DTEND value → all-day date or epoch ms. */
function parseTime(params: Record<string, string>, v: string): { allDay: boolean; value: string | number } {
  if (params.VALUE === "DATE" || /^\d{8}$/.test(v)) return { allDay: true, value: `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` };
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return { allDay: false, value: NaN };
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (m[7] === "Z") return { allDay: false, value: wall };
  // local time in TZID (or floating: treat as the server's zone, which is what a client would do)
  const tz = params.TZID?.replace(/^"|"$/g, "") || Intl.DateTimeFormat().resolvedOptions().timeZone;
  // two passes handle DST edges
  let t = wall - tzOffset(tz, wall);
  t = wall - tzOffset(tz, t);
  return { allDay: false, value: t };
}

/** Every VEVENT in a calendar object (recurring masters are read as their first occurrence). */
export function parseICS(text: string): CalEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out: CalEvent[] = [];
  let cur: Record<string, { params: Record<string, string>; value: string }> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT" && cur) {
      const s = cur.DTSTART ? parseTime(cur.DTSTART.params, cur.DTSTART.value) : null;
      if (cur.UID && s && !(typeof s.value === "number" && Number.isNaN(s.value))) {
        const e = cur.DTEND ? parseTime(cur.DTEND.params, cur.DTEND.value) : null;
        const lm = cur["LAST-MODIFIED"] ? parseTime({}, cur["LAST-MODIFIED"].value).value : undefined;
        out.push({
          uid: cur.UID.value,
          summary: unesc(cur.SUMMARY?.value ?? ""),
          description: cur.DESCRIPTION ? unesc(cur.DESCRIPTION.value) : undefined,
          allDay: s.allDay,
          start: s.value,
          end: e?.value ?? (s.allDay ? nextDay(String(s.value)) : Number(s.value) + 3_600_000),
          lastModified: typeof lm === "number" ? lm : undefined,
          nookId: cur["X-NOOK-ID"]?.value,
        });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i < 0) continue;
      const [name, ...ps] = line.slice(0, i).split(";");
      const params = Object.fromEntries(ps.map((p) => p.split("=") as [string, string]));
      if (!(name.toUpperCase() in cur)) cur[name.toUpperCase()] = { params, value: line.slice(i + 1) };
    }
  }
  return out;
}

export function nextDay(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
