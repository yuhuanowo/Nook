/**
 * A sliding-window limit held in memory, for endpoints whose abuse would cost something (a model call, someone
 * else's free API). It counts per server process: enough for one container; behind several, each has its own count.
 */
export function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  /** `scale` raises the ceiling for a key that stands for many people at once (see http/client-ip.ts) */
  return (key: string, now = Date.now(), scale = 1): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    const ok = recent.length < max * scale;
    if (ok) recent.push(now);
    hits.set(key, recent);
    // keys that went quiet are dropped now and then, so the map can't grow without end; past the hard cap the oldest go
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (now - (v.at(-1) ?? 0) >= windowMs) hits.delete(k);
      for (const k of hits.keys()) {
        if (hits.size <= 5000) break;
        hits.delete(k);
      }
    }
    return ok;
  };
}
