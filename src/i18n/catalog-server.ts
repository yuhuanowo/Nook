/*
 * Both catalogues, for code that runs on the server (API routes, SSR of the static shell, tests). The browser build
 * resolves this module to catalog-browser.ts instead (turbopack.resolveAlias in next.config.ts), so a visitor
 * downloads only the language the room is in, as a separate chunk (catalog.ts loadMessages).
 */
import { MESSAGES } from "./messages";
import type { Lang } from "./lang";
import type { Messages } from "./messages";

export const SERVER_MESSAGES: Partial<Record<Lang, Messages>> = MESSAGES;
