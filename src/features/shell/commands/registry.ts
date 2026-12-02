import type { ComponentType } from "react";

export interface Command {
  id: string;
  title: string;
  keywords?: string[];
  /** single key, e.g. "Space", "R", "1", "?" — also bound as a global hotkey */
  shortcut?: string;
  group?: string;
  icon?: ComponentType<{ className?: string }>;
  run: () => void;
}

const commands = new Map<string, Command>();

export function registerCommand(c: Command) {
  commands.set(c.id, c);
}

export const listCommands = () => [...commands.values()];

/* ------------------------------------------------------------------ *
 * AI HOOK — onUnmatchedQuery(query)
 * The palette always shows a "問 Nook：…" row for the typed text. Selecting it
 * calls onUnmatchedQuery(). The AI-agent owner replaces the handler with
 * setUnmatchedQueryHandler(fn) (e.g. open the chat panel and send `query`).
 * ------------------------------------------------------------------ */
type Handler = (query: string) => void;
let unmatchedHandler: Handler | null = null;
export function setUnmatchedQueryHandler(h: Handler | null) {
  unmatchedHandler = h;
}
export function onUnmatchedQuery(query: string) {
  if (unmatchedHandler) unmatchedHandler(query);
  else void import("sonner").then(({ toast }) => toast.message("Nook 夥伴還在路上", { description: `之後可以直接問：「${query}」` }));
}

/** Normalise a KeyboardEvent into the shortcut vocabulary. */
export function keyName(e: KeyboardEvent): string {
  if (e.key === " ") return "Space";
  return e.key.length === 1 ? e.key.toUpperCase() : e.key;
}
