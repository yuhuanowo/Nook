import { crc32, inflateRawSync } from "node:zlib";

/*
 * A zip reader that never trusts the file: sizes are read from the directory and enforced while inflating
 * (inflate stops at the declared size), paths are checked, and only stored/deflate entries are accepted.
 */
export interface ZipLimits {
  entries: number;
  fileBytes: number;
  totalBytes: number;
  ratio: number;
}

export type ZipFailure = "notZip" | "tooManyFiles" | "fileTooBig" | "totalTooBig" | "unsafePath" | "encrypted" | "unsupported" | "corrupt" | "bomb" | "duplicate";

export class ZipError extends Error {
  code: ZipFailure;
  constructor(code: ZipFailure, message: string) {
    super(message);
    this.code = code;
  }
}

const u16 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
const u32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;

/** A name that stays inside the pack: relative, forward slashes, no "..", no control characters or drive letters. */
export function safePath(name: string): boolean {
  if (!name || name.length > 200 || name.startsWith("/") || name.includes("\\") || name.includes(":")) return false;
  if (/[\u0000-\u001f\u007f]/.test(name)) return false;
  return name.split("/").every((seg) => seg !== ".." && seg !== ".");
}

const junk = (name: string) => name.startsWith("__MACOSX/") || name.split("/").some((s) => s === ".DS_Store" || s.startsWith("._"));

export function readZip(buf: Uint8Array, limits: ZipLimits): Map<string, Uint8Array> {
  if (buf.length < 22) throw new ZipError("notZip", "too short to be a zip");
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (u32(buf, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("notZip", "no zip directory");
  const count = u16(buf, eocd + 10);
  const dirSize = u32(buf, eocd + 12);
  const dirAt = u32(buf, eocd + 16);
  if (count === 0xffff || dirSize === 0xffffffff || dirAt === 0xffffffff) throw new ZipError("unsupported", "zip64 is not supported");
  if (count > limits.entries) throw new ZipError("tooManyFiles", `${count} entries (at most ${limits.entries})`);
  if (dirAt + dirSize > buf.length) throw new ZipError("corrupt", "directory outside the file");

  const out = new Map<string, Uint8Array>();
  let total = 0;
  let p = dirAt;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || u32(buf, p) !== 0x02014b50) throw new ZipError("corrupt", "bad directory entry");
    const flags = u16(buf, p + 8);
    const method = u16(buf, p + 10);
    const crc = u32(buf, p + 16);
    const csize = u32(buf, p + 20);
    const usize = u32(buf, p + 24);
    const nameLen = u16(buf, p + 28);
    const extraLen = u16(buf, p + 30);
    const commentLen = u16(buf, p + 32);
    const local = u32(buf, p + 42);
    if (p + 46 + nameLen > buf.length) throw new ZipError("corrupt", "name outside the file");
    const name = new TextDecoder("utf-8", { fatal: false }).decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;

    const isDir = name.endsWith("/");
    if (!isDir && !safePath(name)) throw new ZipError("unsafePath", name);
    if (isDir && !safePath(name.slice(0, -1))) throw new ZipError("unsafePath", name);
    if (isDir || junk(name)) continue;
    if (flags & 1) throw new ZipError("encrypted", name);
    if (out.has(name)) throw new ZipError("duplicate", name);
    if (usize > limits.fileBytes) throw new ZipError("fileTooBig", `${name}: ${usize} bytes (at most ${limits.fileBytes})`);
    total += usize;
    if (total > limits.totalBytes) throw new ZipError("totalTooBig", `more than ${limits.totalBytes} bytes in all`);
    if (usize > 65536 && usize > Math.max(csize, 1) * limits.ratio) throw new ZipError("bomb", `${name} expands ${Math.round(usize / Math.max(csize, 1))}x`);
    if (method !== 0 && method !== 8) throw new ZipError("unsupported", `${name}: compression method ${method}`);

    if (local + 30 > buf.length || u32(buf, local) !== 0x04034b50) throw new ZipError("corrupt", `${name}: bad local header`);
    const start = local + 30 + u16(buf, local + 26) + u16(buf, local + 28);
    if (start + csize > buf.length) throw new ZipError("corrupt", `${name}: data outside the file`);
    const raw = buf.subarray(start, start + csize);
    let data: Uint8Array;
    if (method === 0) {
      if (csize !== usize) throw new ZipError("corrupt", `${name}: stored size differs`);
      data = raw;
    } else {
      try {
        // never produces more than the declared size, whatever the data says
        const inflated = inflateRawSync(raw, { maxOutputLength: Math.max(usize, 1) });
        data = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.length);
      } catch {
        throw new ZipError("bomb", `${name}: inflates past its declared size, or is damaged`);
      }
      if (data.length !== usize) throw new ZipError("corrupt", `${name}: size differs from the directory`);
    }
    if (crc32(data) !== crc) throw new ZipError("corrupt", `${name}: checksum differs`);
    out.set(name, data);
  }
  return out;
}
