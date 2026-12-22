/**
 * The room's idea of "now". Normally the device clock; with 網路校時 on, the
 * device clock plus the offset measured against the server (half the round
 * trip taken off), so a laptop whose clock drifted still shows the right time.
 */
let offset = 0;

export const clockNow = () => Date.now() + offset;
export const clockOffset = () => offset;

export async function syncNetworkTime(): Promise<number | null> {
  try {
    const t0 = Date.now();
    const r = await fetch("/api/time", { cache: "no-store" });
    const t1 = Date.now();
    const { now } = (await r.json()) as { now: number };
    offset = Math.round(now - (t0 + t1) / 2);
    return offset;
  } catch {
    return null;
  }
}

export function resetNetworkTime() {
  offset = 0;
}
