/*
 * The composer's own commands, as Claude Code has them. `/clear`, `/usage` and `/help` happen here; `/compact` and
 * `/context` are about the conversation the server holds, so they go there. In Chinese or English, either way.
 */
export type BuiltIn = "clear" | "compact" | "context" | "usage" | "help";
export const BUILT_INS: BuiltIn[] = ["clear", "compact", "context", "usage", "help"];

const NAMES: Record<string, BuiltIn> = {
  clear: "clear",
  new: "clear",
  reset: "clear",
  compact: "compact",
  context: "context",
  usage: "usage",
  cost: "usage",
  help: "help",
  // i18n: keep-block
  新對話: "clear",
  清除: "clear",
  整理對話: "compact",
  壓縮: "compact",
  對話用量: "context",
  用量: "usage",
  花費: "usage",
  說明: "help",
  指令: "help",
  // i18n: end
};

/** "/compact 留下公式" → compact, with what to keep; null for anything else (a skill, a plain sentence). */
export function builtIn(text: string): { id: BuiltIn; rest: string } | null {
  const m = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(text.trim());
  const id = m && Object.hasOwn(NAMES, m[1].toLowerCase()) ? NAMES[m[1].toLowerCase()] : undefined;
  return id ? { id, rest: m?.[2]?.trim() ?? "" } : null;
}
