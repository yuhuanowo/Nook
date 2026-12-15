import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { rawZip } from "./test-fixtures.ts";
import { readZip, safePath, ZipError, type ZipFailure, type ZipLimits } from "./zip.ts";

const limits: ZipLimits = { entries: 10, fileBytes: 1000, totalBytes: 3000, ratio: 50 };
const data = (n: number, v = 1) => new Uint8Array(n).fill(v);
const code = (fn: () => unknown): ZipFailure | "no error" => {
  try {
    fn();
    return "no error";
  } catch (e) {
    if (e instanceof ZipError) return e.code;
    throw e;
  }
};

describe("readZip", () => {
  it("reads stored and deflated files", () => {
    const m = readZip(
      rawZip([
        { name: "a.txt", data: new TextEncoder().encode("hello"), method: 0 },
        { name: "d/b.txt", data: data(500, 9) },
      ]),
      limits,
    );
    expect(new TextDecoder().decode(m.get("a.txt"))).toBe("hello");
    expect(m.get("d/b.txt")).toEqual(data(500, 9));
  });

  it("skips folders and the junk a Mac adds", () => {
    const m = readZip(
      rawZip([
        { name: "d/", data: data(0), method: 0 },
        { name: "__MACOSX/._a", data: data(4) },
        { name: ".DS_Store", data: data(4) },
        { name: "a", data: data(4) },
      ]),
      limits,
    );
    expect([...m.keys()]).toEqual(["a"]);
  });

  it("refuses paths that leave the pack", () => {
    for (const name of ["../evil.png", "a/../../evil.png", "/etc/passwd", "C:/x.png", "a\\b.png", "a/./b", "a\u0000b"]) {
      expect(
        code(() => readZip(rawZip([{ name, data: data(4) }]), limits)),
        name,
      ).toBe("unsafePath");
    }
    expect(safePath("scenes/a-b_c.png")).toBe(true);
    expect(safePath("")).toBe(false);
  });

  it("caps how many files, how big one is, how big all are", () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ name: `f${i}`, data: data(4) }));
    expect(code(() => readZip(rawZip(many), limits))).toBe("tooManyFiles");
    expect(code(() => readZip(rawZip([{ name: "big", data: data(1001, 1) }]), limits))).toBe("fileTooBig");
    const four = [0, 1, 2, 3].map((i) => ({ name: `f${i}`, data: Uint8Array.from({ length: 900 }, (_, j) => (j * 7 + i) & 255), method: 0 as const }));
    expect(code(() => readZip(rawZip(four), limits))).toBe("totalTooBig");
  });

  it("stops a zip that expands far beyond its size", () => {
    // a megabyte of zeros is a few KB deflated: the declared size is honest, the ratio is the giveaway
    expect(code(() => readZip(rawZip([{ name: "z", data: data(900_000, 0) }]), { ...limits, fileBytes: 2_000_000, totalBytes: 2_000_000 }))).toBe("bomb");
  });

  it("stops a zip whose directory lies about the size (it never inflates past the claim)", () => {
    const real = data(5000, 0);
    const lie = rawZip([{ name: "z", data: real, usize: 100, csize: deflateRawSync(real).length }]);
    expect(code(() => readZip(lie, limits))).toBe("bomb");
    const short = rawZip([{ name: "z", data: data(200, 3), usize: 300 }]);
    expect(code(() => readZip(short, limits))).toBe("corrupt");
  });

  it("refuses encrypted, zip64, damaged and unsupported zips", () => {
    expect(code(() => readZip(rawZip([{ name: "a", data: data(4), flags: 1 }]), limits))).toBe("encrypted");
    expect(code(() => readZip(rawZip([{ name: "a", data: data(4) }], { zip64: true }), limits))).toBe("unsupported");
    expect(code(() => readZip(rawZip([{ name: "a", data: data(4), crc: 123 }]), limits))).toBe("corrupt");
    expect(code(() => readZip(Uint8Array.from([1, 2, 3]), limits))).toBe("notZip");
    expect(code(() => readZip(new TextEncoder().encode("not a zip, just a long enough line of text"), limits))).toBe("notZip");
    expect(
      code(() =>
        readZip(
          rawZip([
            { name: "a", data: data(4), method: 0 },
            { name: "a", data: data(4), method: 0 },
          ]),
          limits,
        ),
      ),
    ).toBe("duplicate");
  });
});
