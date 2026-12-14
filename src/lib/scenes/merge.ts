import { CLOCK_SLACK_MS } from "./limits";
import type { SceneMeta } from "./types";

/** a timestamp from a device can be at most a minute ahead of the server's clock */
export const clampUpdatedAt = (t: number, now: number) => Math.min(Number.isFinite(t) ? Math.floor(t) : now, now + CLOCK_SLACK_MS);

export type Step =
  /** only here and still alive: send it to the account */
  | { id: string; do: "upload" }
  /** only on the account: remember its metadata (the bytes come when needed) */
  | { id: string; do: "adopt" }
  /** this device's copy is newer: send the metadata (or the delete) */
  | { id: string; do: "push" }
  /** the account's copy is newer: take it (a delete removes the bytes here) */
  | { id: string; do: "pull" };

/**
 * Per scene, the later `updatedAt` wins; a tie changes nothing. A scene only this device knows
 * is uploaded unless it was already deleted; one only the account knows is adopted unless deleted.
 */
export function planSync(local: SceneMeta[], remote: SceneMeta[]): Step[] {
  const steps: Step[] = [];
  const r = new Map(remote.map((m) => [m.id, m]));
  const seen = new Set<string>();
  for (const l of local) {
    seen.add(l.id);
    const o = r.get(l.id);
    if (!o) {
      if (!l.deleted) steps.push({ id: l.id, do: "upload" });
    } else if (l.updatedAt > o.updatedAt) steps.push({ id: l.id, do: "push" });
    else if (l.updatedAt < o.updatedAt) steps.push({ id: l.id, do: "pull" });
  }
  for (const o of remote) if (!seen.has(o.id) && !o.deleted) steps.push({ id: o.id, do: "adopt" });
  return steps;
}

/** a delete wins over any later edit of a scene that is gone (nothing brings it back) */
export function mergeEdit<T extends { deleted: boolean; updatedAt: number }>(current: T, edit: Partial<T> & { updatedAt: number }, now: number): T {
  if (current.deleted) return current;
  const at = clampUpdatedAt(edit.updatedAt, now);
  return at > current.updatedAt ? { ...current, ...edit, updatedAt: at } : current;
}

export const totalBytes = (list: Pick<SceneMeta, "size" | "thumbSize" | "deleted">[]) => list.reduce((n, m) => (m.deleted ? n : n + m.size + m.thumbSize), 0);
