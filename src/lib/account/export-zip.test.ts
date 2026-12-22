import { randomBytes } from "node:crypto";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { safeName, uniquePath } from "./export";
import { slices, zipStream, type ZipEntry } from "./export-zip";
import { begin, issueTicket, spendTicket } from "./export-guard";

describe("zipStream", () => {
  it("makes a valid archive whose entries read back byte for byte", async () => {
    const a = randomBytes(200_000);
    const entries: ZipEntry[] = [
      {
        path: "README.md",
        chunks: async function* () {
          yield "# hello\n";
          yield "世界\n";
        },
      },
      { path: "files/a.bin", store: true, chunks: () => slices(a, 30_000) },
      { path: "empty.txt", chunks: async function* () {} },
    ];
    const chunks: Buffer[] = [];
    await pipeline(zipStream(entries), new Writable({ write: (c, _e, cb) => (chunks.push(c), cb()) }));
    const zip = await JSZip.loadAsync(Buffer.concat(chunks));
    expect(Object.keys(zip.files).sort()).toEqual(["README.md", "empty.txt", "files/a.bin"]);
    expect(await zip.file("README.md")!.async("string")).toBe("# hello\n世界\n");
    expect(Buffer.from(await zip.file("files/a.bin")!.async("uint8array")).equals(a)).toBe(true);
    expect(await zip.file("empty.txt")!.async("string")).toBe("");
  });

  it("reads each entry only when the archive reaches it, and holds only what the reader hasn't taken yet, for 300 MB of files", async () => {
    const FILES = 12;
    const SIZE = 25 * 1024 * 1024; // the largest file Nook accepts
    let loaded = 0;
    let live = 0;
    let maxLive = 0;
    let produced = 0; // bytes the entries have handed over
    let total = 0; // bytes the reader has taken
    let maxAhead = 0; // the most the archive ever held between the two: what a pile-up would grow
    const entries: ZipEntry[] = Array.from({ length: FILES }, (_, i) => ({
      path: `files/f${i}.bin`,
      store: true,
      chunks: async function* () {
        loaded++;
        live++;
        maxLive = Math.max(maxLive, live);
        try {
          for await (const s of slices(randomBytes(SIZE))) {
            produced += s.length;
            maxAhead = Math.max(maxAhead, produced - total);
            yield s;
          }
        } finally {
          live--;
        }
      },
    }));
    const seenAtStart = loaded;
    await pipeline(
      zipStream(entries),
      new Writable({
        write(c, _e, cb) {
          total += c.length;
          // a slow reader (a browser on a slow line) that stops every 8 MB: the producer must wait, not pile up
          if (total % (8 * 1024 * 1024) < c.length) setTimeout(cb, 1);
          else cb();
        },
      }),
    );
    expect(seenAtStart).toBe(0);
    expect(loaded).toBe(FILES);
    expect(maxLive).toBe(1); // one file at a time
    expect(total).toBeGreaterThan(FILES * SIZE);
    // 300 MB went through; never more than about one stop's worth (8 MB) plus the streams' buffers sat in between.
    // (Counted, not read off the process's memory: that moves with when the garbage collector runs.)
    expect(maxAhead).toBeLessThan(16 * 1024 * 1024);
  }, 120_000);
});

describe("names in the archive", () => {
  it("are safe on every system and unique", () => {
    expect(safeName("../../etc/passwd", "x")).toBe("_.._etc_passwd");
    expect(safeName(".hidden", "x")).toBe("hidden");
    expect(safeName("a:b*c?.pdf", "x")).toBe("a_b_c_.pdf");
    expect(safeName("   ", "fallback")).toBe("fallback");
    expect(safeName("x".repeat(300), "f").length).toBe(100);
    const taken = new Set<string>();
    expect(uniquePath(taken, "files/Math", "a.pdf")).toBe("files/Math/a.pdf");
    expect(uniquePath(taken, "files/Math", "A.pdf")).toBe("files/Math/A (2).pdf");
    expect(uniquePath(taken, "files/Math", "a.pdf")).toBe("files/Math/a (3).pdf");
  });
});

describe("one export at a time, tickets used once", () => {
  it("a second export waits for the first; a ticket works once, for its owner, for two minutes", () => {
    const first = begin("u1", 1000);
    expect(begin("u1", 2000)).toBeNull();
    expect(begin("u2", 2000)).not.toBeNull();
    first!();
    expect(begin("u1", 3000)).not.toBeNull();
    // an export that never reported back frees its place after half an hour
    expect(begin("u1", 3000 + 31 * 60_000)).not.toBeNull();
    const t = issueTicket("u1", 0);
    expect([spendTicket(t, "u1", 1000), spendTicket(t, "u1", 1001)]).toEqual([true, false]);
    expect(spendTicket(issueTicket("u1", 0), "u2", 10)).toBe(false);
    expect(spendTicket(issueTicket("u1", 0), "u1", 3 * 60_000)).toBe(false);
  });
});
