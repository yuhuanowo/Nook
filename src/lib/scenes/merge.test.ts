import { describe, expect, it } from "vitest";
import { clampUpdatedAt, mergeEdit, planSync, totalBytes } from "./merge";
import type { SceneMeta } from "./types";

const scene = (id: string, over: Partial<SceneMeta> = {}): SceneMeta => ({
  id,
  name: id,
  kind: "image",
  mime: "image/webp",
  thumbMime: "image/webp",
  width: 10,
  height: 10,
  size: 100,
  thumbSize: 10,
  animated: false,
  light: "hsl(0 0% 80%)",
  brightness: 0.3,
  focusX: 0.5,
  focusY: 0.5,
  pixelated: false,
  dim: 0,
  deleted: false,
  createdAt: 1,
  updatedAt: 100,
  ...over,
});

describe("planSync: per scene, the later updatedAt wins", () => {
  it("uploads what only this device has, adopts what only the account has", () => {
    expect(planSync([scene("a")], [scene("b")])).toEqual([
      { id: "a", do: "upload" },
      { id: "b", do: "adopt" },
    ]);
  });
  it("does nothing for equal timestamps", () => {
    expect(planSync([scene("a")], [scene("a")])).toEqual([]);
  });
  it("pushes a newer local edit and pulls a newer remote one", () => {
    expect(planSync([scene("a", { updatedAt: 200 })], [scene("a")])).toEqual([{ id: "a", do: "push" }]);
    expect(planSync([scene("a")], [scene("a", { updatedAt: 200 })])).toEqual([{ id: "a", do: "pull" }]);
  });
  it("a delete travels both ways, and never brings a scene back", () => {
    expect(planSync([scene("a", { deleted: true, updatedAt: 300 })], [scene("a", { updatedAt: 200 })])).toEqual([{ id: "a", do: "push" }]);
    expect(planSync([scene("a", { updatedAt: 100 })], [scene("a", { deleted: true, updatedAt: 200 })])).toEqual([{ id: "a", do: "pull" }]);
    expect(planSync([scene("a", { deleted: true })], [])).toEqual([]);
    expect(planSync([], [scene("a", { deleted: true })])).toEqual([]);
  });
});

describe("clampUpdatedAt", () => {
  it("lets a clock run at most a minute ahead", () => {
    expect(clampUpdatedAt(1_000_000 + 10 * 60_000, 1_000_000)).toBe(1_060_000);
    expect(clampUpdatedAt(999, 1_000_000)).toBe(999);
    expect(clampUpdatedAt(NaN, 5)).toBe(5);
  });
});

describe("mergeEdit", () => {
  it("applies a later edit, ignores an older or equal one", () => {
    const cur = scene("a", { updatedAt: 100 });
    expect(mergeEdit(cur, { name: "new", updatedAt: 150 }, 1000)).toMatchObject({ name: "new", updatedAt: 150 });
    expect(mergeEdit(cur, { name: "old", updatedAt: 50 }, 1000)).toBe(cur);
    expect(mergeEdit(cur, { name: "same", updatedAt: 100 }, 1000)).toBe(cur);
  });
  it("caps an edit from the future at now + 60 s", () => {
    expect(mergeEdit(scene("a"), { dim: 0.5, updatedAt: 10 ** 15 }, 5000).updatedAt).toBe(65_000);
  });
  it("a deleted scene stays deleted", () => {
    const gone = scene("a", { deleted: true, updatedAt: 100 });
    expect(mergeEdit(gone, { name: "back", updatedAt: 500 }, 1000)).toBe(gone);
  });
});

describe("totalBytes", () => {
  it("counts the file and thumbnail of living scenes only", () => {
    expect(totalBytes([scene("a"), scene("b", { size: 50 }), scene("c", { deleted: true })])).toBe(110 + 60);
  });
});
