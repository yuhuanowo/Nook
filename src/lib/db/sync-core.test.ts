import { describe, expect, it } from "vitest";
import { lwwMerge, MAX_ROWS_PER_TABLE, parseSyncPush, shouldApply } from "./sync-core";

const subject = (id: string, updatedAt: number) => ({
  id, userId: null, createdAt: 1, updatedAt, deletedAt: null, name: "n", color: "#fff", archived: false,
});

describe("lww", () => {
  it("applies only strictly newer", () => {
    expect(shouldApply(5, undefined)).toBe(true);
    expect(shouldApply(5, 5)).toBe(false);
    expect(shouldApply(6, 5)).toBe(true);
    expect(shouldApply(4, 5)).toBe(false);
  });
  it("merges against local and dedupes incoming", () => {
    const local = new Map([["a", subject("a", 10)], ["b", subject("b", 10)]]);
    const out = lwwMerge(local, [subject("a", 9), subject("b", 11), subject("c", 1), subject("c", 2)]);
    expect(out.map((r) => [r.id, r.updatedAt]).sort()).toEqual([["b", 11], ["c", 2]]);
  });
});

describe("parseSyncPush", () => {
  it("accepts a valid payload", () => {
    expect(parseSyncPush({ since: 0, changes: { subjects: [subject("a", 1)] } }).success).toBe(true);
  });
  it("rejects bad rows and oversize batches", () => {
    expect(parseSyncPush({ since: 0, changes: { subjects: [{ id: "a" }] } }).success).toBe(false);
    expect(parseSyncPush({ since: -1, changes: {} }).success).toBe(false);
    const big = Array.from({ length: MAX_ROWS_PER_TABLE + 1 }, (_, i) => subject(String(i), 1));
    expect(parseSyncPush({ since: 0, changes: { subjects: big } }).success).toBe(false);
  });
});
