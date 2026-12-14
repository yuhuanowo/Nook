import { rateLimit } from "@/lib/rate-limit";

/** Signed-out use (when it is allowed): a small budget per address, shared by the chat and the nudges. */
export const guestBudget = rateLimit(Number(process.env.NOOK_AGENT_HOURLY_LIMIT || 30), 60 * 60_000);
