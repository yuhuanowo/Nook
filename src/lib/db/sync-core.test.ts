import { describe, expect, it } from "vitest";
import { lwwMerge, MAX_ROWS_PER_TABLE, parseSyncPush, shouldApply } from "./sync-core";

const subject = (id: string, updatedAt: number) => ({
  id,
  userId: null,
  createdAt: 1,
  updatedAt,
  deletedAt: null,
  name: "n",
  color: "#fff",
  archived: false,
});

describe("lww", () => {
  it("applies only strictly newer", () => {
    expect(shouldApply(5, undefined)).toBe(true);
    expect(shouldApply(5, 5)).toBe(false);
    expect(shouldApply(6, 5)).toBe(true);
    expect(shouldApply(4, 5)).toBe(false);
  });
  it("merges against local and dedupes incoming", () => {
    const local = new Map([
      ["a", subject("a", 10)],
      ["b", subject("b", 10)],
    ]);
    const out = lwwMerge(local, [subject("a", 9), subject("b", 11), subject("c", 1), subject("c", 2)]);
    expect(out.map((r) => [r.id, r.updatedAt]).sort()).toEqual([
      ["b", 11],
      ["c", 2],
    ]);
  });
});

describe("parseSyncPush", () => {
  it("accepts a valid payload", () => {
    expect(parseSyncPush({ since: 0, changes: { subjects: [subject("a", 1)] } }).success).toBe(true);
  });
  it("fills fields an older saved row lacks instead of failing the push", () => {
    const old = { id: "t", createdAt: 1, updatedAt: 2, deletedAt: null, title: "舊任務", subjectId: null, estimate: 1, done: 0, completedAt: null, order: 1 };
    const r = parseSyncPush({ since: 0, changes: { tasks: [old] } });
    expect(r.success && r.rejected).toEqual([]);
    expect(r.success && r.data.changes.tasks?.[0]).toMatchObject({ day: null, notes: "" });
  });
  it("rejects bad rows and oversize batches", () => {
    // a broken row is left out (and reported), the rest of the push still goes through
    const mixed = parseSyncPush({ since: 0, changes: { subjects: [{ id: "a" }, subject("b", 1)] } });
    expect(mixed.success).toBe(true);
    if (mixed.success) {
      expect(mixed.data.changes.subjects?.map((r) => r.id)).toEqual(["b"]);
      expect(mixed.rejected).toEqual([{ table: "subjects", id: "a" }]);
    }
    expect(parseSyncPush({ since: -1, changes: {} }).success).toBe(false);
    const big = Array.from({ length: MAX_ROWS_PER_TABLE + 1 }, (_, i) => subject(String(i), 1));
    expect(parseSyncPush({ since: 0, changes: { subjects: big } }).success).toBe(false);
  });
});

describe("the sync check knows every column it syncs", () => {
  // a column the check doesn't list is dropped on the way to the server (zod strips unknown keys): a new field
  // silently stayed on one device. Every synced table's columns must be in its row check, and the other way round.
  it("lists exactly the database's columns for each synced table", async () => {
    const { getTableColumns } = await import("drizzle-orm");
    const s = await import("./schema");
    const { rowSchemas } = await import("./sync-core");
    const tables = { subjects: s.subjects, tasks: s.tasks, exams: s.exams, sessions: s.focusSessions, presets: s.presets };
    for (const [name, table] of Object.entries(tables)) {
      // kept by the server alone: its order of changes
      const columns = Object.keys(getTableColumns(table))
        .filter((k) => k !== "serverSeq")
        .sort();
      const checked = Object.keys((rowSchemas as Record<string, { shape: Record<string, unknown> }>)[name].shape).sort();
      expect(checked, name).toEqual(columns);
    }
  });

  it("keeps a session's leaves and a task's time on the way through", () => {
    const now = 1_800_000_000_000;
    const out = parseSyncPush({
      since: 0,
      changes: {
        sessions: [{ id: "s1", createdAt: now, updatedAt: now, phase: "focus", startedAt: now, endedAt: now + 60_000, durationMs: 60_000, leaves: 3, awayMs: 45_000 }],
        tasks: [{ id: "t1", createdAt: now, updatedAt: now, title: "x", planAt: "09:30" }],
      },
    });
    expect(out.success).toBe(true);
    if (!out.success) return;
    expect(out.data.changes.sessions?.[0]).toMatchObject({ leaves: 3, awayMs: 45_000 });
    expect(out.data.changes.tasks?.[0]).toMatchObject({ planAt: "09:30" });
  });
});
