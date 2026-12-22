import { describe, expect, it } from "vitest";
import { PackError, parsePackFiles, parsePackZip, sheetSize, type PackFailure } from "./pack.ts";
import { packFiles, png, rawZip, sceneDef, svg, webp, zipOf } from "./test-fixtures.ts";

const code = (fn: () => unknown): PackFailure | "no error" => {
  try {
    fn();
    return "no error";
  } catch (e) {
    if (e instanceof PackError) return e.code;
    throw e;
  }
};
const manifest = (files: Map<string, Uint8Array>, scenes: unknown[]) => files.set("pack.json", new TextEncoder().encode(JSON.stringify({ format: 1, name: "t", scenes })));

describe("parsePackFiles", () => {
  it("reads a good pack, hashing every file", () => {
    const p = parsePackFiles(packFiles(["a-b", "c-d"]));
    expect(p.scenes.map((s) => s.def.id)).toEqual(["a-b", "c-d"]);
    expect(p.scenes[0].files.map((f) => f.path).sort()).toEqual(["a-b/sheet.png", "a-b/thumb.png"]);
    expect(p.scenes[0].files[0].hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("works out the sheet from the frames", () => {
    expect(sheetSize({ width: 20, height: 12, frameCount: 4, columns: 2 })).toEqual({ width: 40, height: 24 });
    expect(sheetSize({ width: 20, height: 12, frameCount: 4 })).toEqual({ width: 80, height: 12 });
    expect(sheetSize({ width: 20, height: 12, frameCount: 5, columns: 2 })).toEqual({ width: 40, height: 36 });
  });

  it("takes WebP sheets, and a one-frame static layer", () => {
    const f = packFiles(["a-b"], () => ({
      layers: [
        { id: "bg", src: "a-b/sheet.webp", kind: "loop" },
        { id: "sky", src: "a-b/sky.png", kind: "static" },
      ],
    }));
    f.set("a-b/sheet.webp", webp(48, 32));
    f.set("a-b/sky.png", png(24, 16));
    f.delete("a-b/sheet.png");
    expect(code(() => parsePackFiles(f))).toBe("no error");
  });

  it("checks the real size of every picture", () => {
    const f = packFiles();
    f.set("test-hill/sheet.png", png(49, 32));
    expect(code(() => parsePackFiles(f))).toBe("wrongSize");
    const g = packFiles();
    g.set("test-hill/thumb.png", png(100, 100));
    expect(code(() => parsePackFiles(g))).toBe("wrongSize");
  });

  it("reads the type from the bytes, not the name", () => {
    const a = packFiles();
    a.set("test-hill/sheet.png", svg());
    expect(code(() => parsePackFiles(a))).toBe("svg");
    const b = packFiles();
    b.set("test-hill/sheet.png", new TextEncoder().encode("GIF89a\u0001\u0000\u0001\u0000"));
    expect(code(() => parsePackFiles(b))).toBe("notAPicture");
    const c = packFiles();
    c.set("test-hill/sheet.png", new TextEncoder().encode("<html><script>1</script></html>"));
    expect(code(() => parsePackFiles(c))).toBe("notAPicture");
  });

  it("refuses an oversized picture", () => {
    const f = packFiles(["a-b"], () => ({ width: 1000, height: 1000, frameCount: 1, columns: 1, loop: [0, 0], focus: { x: 1, y: 1 }, hotspots: [], presence: [] }));
    f.set("a-b/sheet.png", png(1000, 1000));
    expect(code(() => parsePackFiles(f))).toBe("no error");
    const g = packFiles(["a-b"], () => ({ width: 1000, height: 1000, frameCount: 50, columns: 50, loop: [0, 0], focus: { x: 1, y: 1 }, hotspots: [], presence: [] }));
    g.set("a-b/sheet.png", png(50_000, 1000));
    expect(code(() => parsePackFiles(g))).toBe("tooBigImage");
  });

  it("names what is wrong", () => {
    expect(code(() => parsePackFiles(new Map()))).toBe("noManifest");
    expect(code(() => parsePackFiles(new Map([["pack.json", new TextEncoder().encode("{not json")]])))).toBe("invalid");
    const f = packFiles();
    f.delete("test-hill/thumb.png");
    expect(code(() => parsePackFiles(f))).toBe("missingFile");
    const g = packFiles();
    g.set("notes.txt", new TextEncoder().encode("hi"));
    expect(code(() => parsePackFiles(g))).toBe("unusedFile");
    const h = packFiles();
    manifest(h, [sceneDef("test-hill"), sceneDef("test-hill")]);
    expect(code(() => parsePackFiles(h))).toBe("duplicate");
    const i = packFiles();
    manifest(i, [sceneDef("test-hill", { script: "x" })]);
    expect(code(() => parsePackFiles(i))).toBe("invalid");
  });

  it("keeps the built-in ids and unknown sounds out", () => {
    expect(code(() => parsePackFiles(packFiles(["rainy-window"]), { reserved: new Set(["rainy-window"]) }))).toBe("reservedId");
    expect(code(() => parsePackFiles(packFiles(), { sounds: ["rain"] }))).toBe("unknownSound");
    expect(code(() => parsePackFiles(packFiles(), { sounds: ["rain", "wind"] }))).toBe("no error");
  });
});

describe("parsePackZip", () => {
  it("reads a pack from a zip", () => {
    expect(parsePackZip(zipOf(packFiles())).scenes).toHaveLength(1);
  });
  it("turns zip failures into pack failures", () => {
    expect(code(() => parsePackZip(rawZip([{ name: "../pack.json", data: new Uint8Array(4) }])))).toBe("unsafePath");
    expect(code(() => parsePackZip(new Uint8Array(100)))).toBe("notZip");
  });
});
