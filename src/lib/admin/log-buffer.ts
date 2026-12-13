/**
 * The last server warnings and errors, kept in memory for /admin → 系統 (one container, so one
 * buffer; it empties on restart). Installed once from instrumentation.ts.
 */
export interface LogLine {
  at: number;
  level: "error" | "warn";
  text: string;
}
const MAX = 300;
const g = globalThis as { __nookLog?: LogLine[]; __nookLogInstalled?: boolean };

export function recentLogs(): LogLine[] {
  return [...(g.__nookLog ?? [])].reverse();
}

function fmt(args: unknown[]) {
  return args
    .map((a) =>
      a instanceof Error
        ? `${a.name}: ${a.message}`
        : typeof a === "string"
          ? a
          : (() => {
              try {
                return JSON.stringify(a);
              } catch {
                return String(a);
              }
            })(),
    )
    .join(" ")
    .slice(0, 1000);
}

export function installLogBuffer() {
  if (g.__nookLogInstalled) return;
  g.__nookLogInstalled = true;
  const buf = (g.__nookLog ??= []);
  for (const level of ["error", "warn"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      try {
        const text = fmt(args);
        // Node's own notices about experimental features aren't the app's problems
        if (/ExperimentalWarning|--trace-warnings/.test(text)) return orig(...args);
        buf.push({ at: Date.now(), level, text });
        if (buf.length > MAX) buf.splice(0, buf.length - MAX);
      } catch {
        /* never break logging */
      }
      orig(...args);
    };
  }
}
