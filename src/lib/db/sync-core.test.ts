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
