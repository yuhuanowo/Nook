import { rateLimit } from "@/lib/rate-limit";
import { clientBucket } from "./client-ip";
import { tooMany } from "./body";
import { requestLang } from "@/i18n/server";

/**
 * A per-address limit for routes anyone can call (they cost a render, an outside API call or a model call).
 * Returns null to go on, or the 429 to send: `const limited = await limit(req); if (limited) return limited;`
 */
export function ipLimit(max: number, windowMs: number) {
  const ok = rateLimit(max, windowMs);
  return async (req: Request): Promise<Response | null> => {
    const b = clientBucket(req);
    return ok(b.key, Date.now(), b.scale) ? null : tooMany(await requestLang(req));
  };
}
