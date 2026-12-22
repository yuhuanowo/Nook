import { clientBucket } from "@/lib/http/client-ip";
import { rateLimit } from "@/lib/rate-limit";

const budget = rateLimit(Number(process.env.NOOK_AGENT_HOURLY_LIMIT || 30), 60 * 60_000);

/** Signed-out use (when it is allowed): a small budget per address, shared by the chat and the nudges. True = go on. */
export const guestBudget = (req: Request): boolean => {
  const b = clientBucket(req);
  return budget(b.key, Date.now(), b.scale);
};
