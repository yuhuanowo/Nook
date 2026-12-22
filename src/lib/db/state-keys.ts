/** The stores whose state follows your account between devices (see state-sync.ts). */
export const STATE_KEYS = ["room", "widgets", "alarms", "timer", "music", "scene"] as const;
export type StateKey = (typeof STATE_KEYS)[number];
