/** The Agent SDK's effort levels, and no thinking at all. */
export const THINK_LEVELS = ["off", "low", "medium", "high", "max"] as const;
export type ThinkLevel = (typeof THINK_LEVELS)[number];
export const DEFAULT_THINK: ThinkLevel = "medium";
