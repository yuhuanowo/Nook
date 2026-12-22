/**
 * For a `.catch` on work that may fail without stopping what called it (a usage record, an index, a clean-up):
 * the caller goes on, and whoever runs the server still learns what failed and why.
 *   void index(...).catch(logFailure("indexing a study item"))
 */
export const logFailure =
  (what: string, level: "warn" | "error" = "warn") =>
  (e: unknown) =>
    console[level](`[nook] ${what} failed:`, e instanceof Error ? e.message : e);
