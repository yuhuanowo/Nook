import { describe, expect, it } from "vitest";
import { validateManifest } from "./manifest";

const ok = { id: "a", title: "T", artist: "A", url: "/music/a.mp3", license: "CC0", source: "https://x.org" };

describe("validateManifest", () => {
  it("accepts empty and valid", () => {
    expect(validateManifest([]).tracks).toEqual([]);
    expect(validateManifest([ok, { ...ok, id: "b", mood: "jazzy" }]).tracks).toHaveLength(2);
  });
  it("rejects missing licence, bad url, duplicates, non-arrays", () => {
    const r = validateManifest([{ ...ok, license: "" }, { ...ok, id: "c", url: "http://x" }, ok, ok]);
    expect(r.tracks).toHaveLength(1);
    expect(r.errors).toHaveLength(3);
    expect(validateManifest({}).errors).toHaveLength(1);
  });
});
