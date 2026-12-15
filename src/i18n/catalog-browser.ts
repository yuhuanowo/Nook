import type { Lang } from "./lang";
import type { Messages } from "./messages";

/** In the browser nothing is bundled up front; see catalog.ts. */
export const SERVER_MESSAGES: Partial<Record<Lang, Messages>> = {};
