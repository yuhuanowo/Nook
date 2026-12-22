import en from "../../messages/en.json";
import zh from "../../messages/zh-TW.json";
import type { Lang } from "./lang";

/** Both catalogs (messages/*.json, one namespace per feature plus YunUI's own `common`, `components`, `content`). zh-TW is the source; en has the same keys. */
export const MESSAGES: Record<Lang, typeof zh> = { "zh-TW": zh, en };
export type Messages = typeof zh;
