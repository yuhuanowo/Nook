/**
 * Browser sync runner. Plain module (no top-level window access); the
 * `useSync` hook uses React hooks so only import it from client components.
 */
import { useEffect } from "react";
import { create } from "zustand";
import type { SyncPull, SyncPush, SyncTable } from "./types";
import { lwwMerge } from "./sync-core";
import { dirtyStateCount, forgetStateSync, syncState, watchState } from "./state-sync";
import { adoptAccount, getOwner, setOwner } from "./owner";

const CURSOR_KEY = "nook.sync.cursor";
const CLAIMED_KEY = "nook.sync.claimed";
const TABLES: SyncTable[] = ["subjects", "tasks", "exams", "sessions", "presets"];
const BATCH = 1000;

type Row = { id: string; userId: string | null; updatedAt: number };
type AnyTable = {
  get(id: string): Promise<Row | undefined>;
  bulkGet(ids: string[]): Promise<(Row | undefined)[]>;
  bulkPut(rows: Row[]): Promise<unknown>;
  toCollection(): { modify(fn: (r: Row) => void): Promise<number> };
};

/** The cursor belongs to the account it was fetched for: another owner's position is worthless (and unsafe). */
const readCursor = (owner: string) => {
  try {
    const c = JSON.parse(localStorage.getItem(CURSOR_KEY) ?? "null") as { o?: string; n?: number } | null;
    return c?.o === owner ? Number(c.n) || 0 : 0;
  } catch {
    return 0;
  }
};
const writeCursor = (owner: string, n: number) => {
  try {
    localStorage.setItem(CURSOR_KEY, JSON.stringify({ o: owner, n }));
  } catch {}
};

/** Claim signed-out rows for `userId` (once per user) and queue them for push. */
export async function claimLocalRows(userId: string) {
  const { getDb } = await import("./local");
  const db = getDb();
  let claimed: string | null = null;
  try {
    claimed = localStorage.getItem(CLAIMED_KEY);
  } catch {}
  if (claimed === userId) return;
  const now = Date.now();
  for (const name of TABLES) {
    const table = db[name] as unknown as AnyTable;
    const ids: string[] = [];
    await table.toCollection().modify((r) => {
      // signed-out rows, and rows left by an account that was deleted here
      if (r.userId !== userId) {
        r.userId = userId;
        r.updatedAt = Math.max(r.updatedAt, now);
        ids.push(r.id);
      }
    });
    if (ids.length) await db.outbox.bulkAdd(ids.map((rowId) => ({ table: name, rowId, at: now })));
  }
  try {
    localStorage.setItem(CLAIMED_KEY, userId);
  } catch {}
}

/** What the account pane shows: when the last round finished, and whether it failed. */
export const useSyncStatus = create<{ at: number | null; error: string | null; busy: boolean }>()(() => ({ at: null, error: null, busy: false }));

let running: Promise<void> | null = null;

/** One push+pull round. Safe to call concurrently (coalesced). */
export function syncNow(userId: string): Promise<void> {
  if (!running) useSyncStatus.setState({ busy: true });
  return (running ??= run(userId)
    .then(() => useSyncStatus.setState({ at: Date.now(), error: null }))
    .catch((e: Error) => {
      useSyncStatus.setState({ error: navigator.onLine ? e.message : "離線中" });
      throw e;
    })
    .finally(() => {
      running = null;
      useSyncStatus.setState({ busy: false });
    }));
}

async function run(userId: string) {
  // never upload one owner's rows or room under another account
  if (getOwner() !== userId) throw new Error("this device's data belongs to someone else");
  const { getDb } = await import("./local");
  const db = getDb();
  await claimLocalRows(userId);

  for (let round = 0; round < 10; round++) {
    const entries = await db.outbox.orderBy("id").limit(BATCH).toArray();
    const changes: SyncPush["changes"] = {};
    for (const name of TABLES) {
      const ids = [...new Set(entries.filter((e) => e.table === name).map((e) => e.rowId))];
      if (!ids.length) continue;
      const rows = (await (db[name] as unknown as AnyTable).bulkGet(ids)).filter(Boolean);
      if (rows.length) (changes as Record<string, unknown>)[name] = rows;
    }
    const since = readCursor(userId);
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ since, changes } satisfies SyncPush),
    });
    if (!res.ok) throw new Error(`sync failed: ${res.status}`);
    const pull = (await res.json()) as SyncPull;

    // Apply pulled rows (LWW against local; never clobber unpushed newer edits).
    for (const name of TABLES) {
      const incoming = (pull.changes[name] ?? []) as unknown as Row[];
      if (!incoming.length) continue;
      const table = db[name] as unknown as AnyTable;
      await db.transaction("rw", db[name], async () => {
        const existing = await table.bulkGet(incoming.map((r) => r.id));
        const local = new Map<string, Row>();
        existing.forEach((r) => r && local.set(r.id, r));
        const winners = lwwMerge(local, incoming);
        if (winners.length) await table.bulkPut(winners);
      });
    }
    if (entries.length)
      await db.outbox
        .where("id")
        .belowOrEqual(entries[entries.length - 1].id!)
        .delete();
    writeCursor(userId, pull.cursor);

    const more = entries.length === BATCH || countRows(pull) >= 5000;
    if (!more) break;
  }
  // and the room itself: widgets, look, alarms, timer settings, music, scene
  await syncState();
}

function countRows(p: SyncPull) {
  return Object.values(p.changes).reduce((n, r) => n + (r?.length ?? 0), 0);
}

/** What the account does not have yet: queued rows and room stores waiting to go up, and custom scenes. */
export async function pendingChanges(): Promise<{ changes: number; scenes: number }> {
  const { getDb } = await import("./local");
  const { pendingScenes } = await import("@/lib/scenes/sync");
  return { changes: (await getDb().outbox.count()) + dirtyStateCount(), scenes: await pendingScenes() };
}

/** Run sync on sign-in, ~2 s after any local edit, every 60 s, on `online` and on tab becoming visible. */
export function useSync(userId: string | null | undefined) {
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let stop = () => {};
    // another person's data on this device is wiped (and the page reloaded) before anything syncs
    void adoptAccount(userId).then((r) => {
      if (r === "reload") return location.reload();
      if (!cancelled) stop = start(userId);
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [userId]);
}

function start(userId: string) {
  const go = () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    syncNow(userId).catch(() => {});
  };
  // every local write queues an outbox entry; push shortly after, coalescing bursts
  let soon = 0;
  const onWrite = () => {
    window.clearTimeout(soon);
    soon = window.setTimeout(go, 2000);
  };
  let offHook = () => {};
  // a change to the room's own state (widgets, look…) also goes up shortly after; the first
  // round waits until the stores are watched so it can pull and push them too
  void watchState(onWrite).then(go);
  void import("./local").then(({ getDb }) => {
    const outbox = getDb().outbox;
    outbox.hook("creating", onWrite);
    offHook = () => outbox.hook("creating").unsubscribe(onWrite);
  });
  const onVis = () => document.visibilityState === "visible" && go();
  const t = setInterval(go, 60_000);
  window.addEventListener("online", go);
  document.addEventListener("visibilitychange", onVis);
  return () => {
    offHook();
    window.clearTimeout(soon);
    clearInterval(t);
    window.removeEventListener("online", go);
    document.removeEventListener("visibilitychange", onVis);
  };
}

/** Account deleted: this device keeps its copy as its own again; the next account starts a fresh claim and cursor. */
export function forgetSyncState() {
  setOwner(null);
  try {
    localStorage.removeItem(CURSOR_KEY);
    localStorage.removeItem(CLAIMED_KEY);
  } catch {}
  forgetStateSync();
  useSyncStatus.setState({ at: null, error: null });
}
