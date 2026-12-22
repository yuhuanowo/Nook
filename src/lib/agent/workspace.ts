import "server-only";
import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { userWorkspaceFiles } from "@/lib/db/schema";
import { logFailure } from "@/lib/log";
import { agentDirs } from "./env";

/*
 * The companion's workspace: a folder of its own for each person, like Cowork's. What they attach and what the
 * companion writes (handouts, slides, spreadsheets, notes as files) lives there; the companion reads, writes and
 * edits files in it with the SDK's file tools, and nowhere else (the PreToolUse guard in session.ts).
 *
 * The companion works on a copy on this server's disk (<agent root>/users/<id>/workspace); the copy that lasts is in
 * Postgres (user_workspace_files), restored before a turn and written back after it. A signed-out visitor gets a
 * folder for the session only.
 */

export const FILE_LIMIT = 25 * 1024 * 1024;
export const TOTAL_LIMIT = 200 * 1024 * 1024;
const MAX_FILES = 2000;

const slug = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 24);

/** The folder on disk: one per person (or per signed-out session). */
export function workspaceDir(owner: { userId: string | null; key: string }): string {
  const { root } = agentDirs();
  return owner.userId ? path.join(/* turbopackIgnore: true */ root, "users", slug(owner.userId), "workspace") : path.join(/* turbopackIgnore: true */ root, "guests", slug(owner.key), "workspace");
}

/**
 * A path the student or the companion gave, as a clean relative path inside the workspace, or null. No absolute
 * paths, no "..", nothing under .claude/ (what could change how the companion runs), no control characters.
 */
export function cleanPath(p: string): string | null {
  if (typeof p !== "string" || !p || p.length > 300 || /[\u0000-\u001f]/.test(p)) return null;
  const norm = path.posix.normalize(p.replace(/\\/g, "/")).replace(/^\.\/+/, "");
  if (!norm || norm === "." || norm.startsWith("/") || norm.startsWith("../") || norm === ".." || /^[A-Za-z]:/.test(norm)) return null;
  if (norm.split("/").some((seg) => seg === ".." || seg === ".claude" || seg === "")) return null;
  return norm;
}

/**
 * Whether a path the companion's tool will touch is inside its workspace, and allowed. Both sides are compared as
 * real paths: the CLI hands over resolved absolute paths (on macOS /var is /private/var), and a symlink in the folder
 * that points out of it counts as out. A path that doesn't exist yet is judged by its nearest existing folder.
 */
export async function insideWorkspace(dir: string, target: string, opts: { write?: boolean } = {}): Promise<boolean> {
  let realDir: string;
  try {
    realDir = await realpath(/* turbopackIgnore: true */ dir);
  } catch {
    return false;
  }
  let probe = path.resolve(/* turbopackIgnore: true */ dir, target);
  const rest: string[] = [];
  let full: string | null = null;
  for (;;) {
    try {
      full = path.join(/* turbopackIgnore: true */ await realpath(/* turbopackIgnore: true */ probe), ...rest);
      break;
    } catch {
      const up = path.dirname(probe);
      if (up === probe) return false;
      rest.unshift(path.basename(probe));
      probe = up;
    }
  }
  const rel = path.relative(realDir, full);
  if (rel === "") return !opts.write;
  if (rel.startsWith("..") || path.isAbsolute(rel)) return false;
  return cleanPath(rel.split(path.sep).join("/")) !== null;
}

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json",
  html: "text/html; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
export const mimeOf = (p: string) => MIME[p.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

export interface WorkspaceFile {
  path: string;
  size: number;
  mime: string;
  updatedAt: number;
}

export async function listWorkspace(userId: string): Promise<WorkspaceFile[]> {
  return getServerDb()
    .select({ path: userWorkspaceFiles.path, size: userWorkspaceFiles.size, mime: userWorkspaceFiles.mime, updatedAt: userWorkspaceFiles.updatedAt })
    .from(userWorkspaceFiles)
    .where(eq(userWorkspaceFiles.userId, userId))
    .orderBy(userWorkspaceFiles.path);
}

export async function readWorkspaceFile(userId: string, p: string) {
  const clean = cleanPath(p);
  if (!clean) return null;
  const [row] = await getServerDb()
    .select()
    .from(userWorkspaceFiles)
    .where(and(eq(userWorkspaceFiles.userId, userId), eq(userWorkspaceFiles.path, clean)));
  return row ?? null;
}

export class WorkspaceError extends Error {
  constructor(
    public code: "bad-path" | "too-large" | "full",
    message: string,
  ) {
    super(message);
  }
}

/** Put a file in (an upload, an attachment, a file a tool made): into the lasting copy and onto the disk if it is there. */
export async function putWorkspaceFile(userId: string, p: string, bytes: Buffer, opts: { dir?: string } = {}): Promise<WorkspaceFile> {
  const clean = cleanPath(p);
  if (!clean) throw new WorkspaceError("bad-path", `not a path in the workspace: ${p}`);
  if (bytes.length > FILE_LIMIT) throw new WorkspaceError("too-large", `over ${FILE_LIMIT / 1024 / 1024} MB`);
  const others = (await listWorkspace(userId)).filter((f) => f.path !== clean);
  if (others.reduce((n, f) => n + f.size, 0) + bytes.length > TOTAL_LIMIT || others.length >= MAX_FILES) throw new WorkspaceError("full", "the workspace is full");
  const row = { userId, path: clean, bytes, size: bytes.length, mime: mimeOf(clean), updatedAt: Date.now() };
  await getServerDb()
    .insert(userWorkspaceFiles)
    .values(row)
    .onConflictDoUpdate({ target: [userWorkspaceFiles.userId, userWorkspaceFiles.path], set: { bytes, size: row.size, mime: row.mime, updatedAt: row.updatedAt } });
  if (opts.dir) await writeOnDisk(opts.dir, clean, bytes, row.updatedAt);
  return { path: clean, size: row.size, mime: row.mime, updatedAt: row.updatedAt };
}

export async function deleteWorkspaceFile(userId: string, p: string, opts: { dir?: string } = {}) {
  const clean = cleanPath(p);
  if (!clean) return false;
  const gone = await getServerDb()
    .delete(userWorkspaceFiles)
    .where(and(eq(userWorkspaceFiles.userId, userId), eq(userWorkspaceFiles.path, clean)))
    .returning({ path: userWorkspaceFiles.path });
  if (opts.dir) await rm(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ opts.dir, clean), { force: true }).catch(logFailure("removing a workspace file from disk"));
  return gone.length > 0;
}

async function writeOnDisk(dir: string, rel: string, bytes: Buffer, at: number) {
  const abs = path.join(/* turbopackIgnore: true */ dir, rel);
  await mkdir(/* turbopackIgnore: true */ path.dirname(abs), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ abs, bytes);
  // the disk copy carries the lasting copy's time: a later change on disk is what syncBack picks up
  await utimes(/* turbopackIgnore: true */ abs, at / 1000, at / 1000);
}

/** Files on disk under the workspace (not .claude/, not symlinks), relative, with size and time. */
export async function walk(dir: string): Promise<Map<string, { size: number; mtime: number }>> {
  const out = new Map<string, { size: number; mtime: number }>();
  async function visit(d: string) {
    let entries;
    try {
      entries = await readdir(/* turbopackIgnore: true */ d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const abs = path.join(/* turbopackIgnore: true */ d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (e.name !== ".claude") await visit(abs);
        continue;
      }
      if (!e.isFile()) continue;
      const rel = path.relative(dir, abs).split(path.sep).join("/");
      if (!cleanPath(rel)) continue;
      const st = await stat(/* turbopackIgnore: true */ abs);
      out.set(rel, { size: st.size, mtime: Math.round(st.mtimeMs) });
      if (out.size > MAX_FILES) return;
    }
  }
  await visit(dir);
  return out;
}

/** Before a turn: the disk copy matches the lasting one (restored after a deploy, or changed from another device). */
export async function materialize(userId: string, dir: string) {
  await mkdir(/* turbopackIgnore: true */ dir, { recursive: true });
  const rows = await getServerDb().select().from(userWorkspaceFiles).where(eq(userWorkspaceFiles.userId, userId));
  const disk = await walk(dir);
  for (const r of rows) {
    const d = disk.get(r.path);
    if (!d || d.size !== r.size || Math.abs(d.mtime - r.updatedAt) > 1500) await writeOnDisk(dir, r.path, r.bytes, r.updatedAt);
    disk.delete(r.path);
  }
  // on disk but not in the lasting copy: deleted elsewhere (from the 檔案 list, another server)
  for (const rel of disk.keys()) await rm(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ dir, rel), { force: true });
}

/** After a turn: what the companion wrote, changed or removed on disk goes into the lasting copy. Returns the paths it took in. */
export async function syncBack(userId: string, dir: string, opts: { restored?: boolean } = {}): Promise<{ saved: string[]; removed: string[]; skipped: string[] }> {
  const rows = await listWorkspace(userId);
  const known = new Map(rows.map((r) => [r.path, r]));
  const disk = await walk(dir);
  const saved: string[] = [];
  const skipped: string[] = [];
  let total = 0;
  for (const [rel, d] of disk) {
    const r = known.get(rel);
    total += d.size;
    if (r && r.size === d.size && Math.abs(r.updatedAt - d.mtime) <= 1500) continue;
    if (d.size > FILE_LIMIT || total > TOTAL_LIMIT) {
      skipped.push(rel);
      continue;
    }
    const abs = path.join(/* turbopackIgnore: true */ dir, rel);
    if ((await lstat(/* turbopackIgnore: true */ abs)).isSymbolicLink()) continue;
    const bytes = await readFile(/* turbopackIgnore: true */ abs);
    const at = Date.now();
    await getServerDb()
      .insert(userWorkspaceFiles)
      .values({ userId, path: rel, bytes, size: bytes.length, mime: mimeOf(rel), updatedAt: at })
      .onConflictDoUpdate({ target: [userWorkspaceFiles.userId, userWorkspaceFiles.path], set: { bytes, size: bytes.length, mime: mimeOf(rel), updatedAt: at } });
    await utimes(/* turbopackIgnore: true */ abs, at / 1000, at / 1000);
    saved.push(rel);
  }
  // a file missing here was removed by the companion only if it was here at the start: after a restore that failed
  // halfway, "missing" means it never arrived, and removing it would lose the lasting copy
  const removed = opts.restored === false ? [] : rows.filter((r) => !disk.has(r.path)).map((r) => r.path);
  for (const p of removed)
    await getServerDb()
      .delete(userWorkspaceFiles)
      .where(and(eq(userWorkspaceFiles.userId, userId), eq(userWorkspaceFiles.path, p)));
  if (skipped.length) console.warn(`[nook] workspace of ${userId}: not kept (over the limits): ${skipped.join(", ")}`);
  return { saved, removed, skipped };
}
