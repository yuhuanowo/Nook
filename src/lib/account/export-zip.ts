import { Readable } from "node:stream";
import JSZip from "jszip";

/** One file in the archive. `chunks` runs only when the archive reaches it, so nothing is read before its turn. */
export interface ZipEntry {
  path: string;
  /** already compressed (pictures, PDFs, video…): stored as is */
  store?: boolean;
  chunks: () => AsyncIterable<Uint8Array | string>;
}

/**
 * A zip made as it is read: each entry's bytes are fetched when the archive gets to it, compressed in pieces and
 * sent on, and the next entry waits until the reader has taken what is already there. Memory stays at about one
 * entry's worth (the largest file is 25 MB) plus the stream's buffers, however big the whole archive is: 300 MB of files
 * need no more than one 25 MB file.
 */
export function zipStream(entries: readonly ZipEntry[]): Readable {
  const zip = new JSZip();
  for (const e of entries) {
    const source = Readable.from(
      (async function* () {
        for await (const c of e.chunks()) yield typeof c === "string" ? Buffer.from(c, "utf8") : Buffer.from(c.buffer, c.byteOffset, c.byteLength);
      })(),
      { objectMode: false, highWaterMark: 64 * 1024 },
    );
    zip.file(e.path, source, { binary: true, createFolders: false, compression: e.store ? "STORE" : "DEFLATE", compressionOptions: e.store ? undefined : { level: 6 }, date: new Date() });
  }
  // JSZip's stream is an old-style (readable-stream 2) one: wrapped into a native stream, which keeps pause/resume as backpressure
  // and gives the caller the usual end / close / error events
  return new Readable({ highWaterMark: 64 * 1024 }).wrap(zip.generateNodeStream({ streamFiles: true, type: "nodebuffer" }) as never);
}

/** A buffer in slices, so it is compressed and sent a piece at a time. */
export async function* slices(b: Uint8Array, size = 64 * 1024): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < b.length; i += size) yield b.subarray(i, Math.min(b.length, i + size));
}
