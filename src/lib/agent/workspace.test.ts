import { mkdir, mkdtemp, realpath, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { cleanPath, insideWorkspace } from "./workspace";

describe("workspace paths", () => {
  it("keeps clean relative paths and refuses anything that leaves or reaches into .claude", () => {
    expect(cleanPath("講義/第三章.docx")).toBe("講義/第三章.docx");
    expect(cleanPath("./a/b.md")).toBe("a/b.md");
    expect(cleanPath("a\\b.md")).toBe("a/b.md");
    for (const bad of ["", "/etc/passwd", "../x", "a/../../x", "..", "C:/x", ".claude/settings.json", "a/.claude/skills/x.md", "a\u0000b", "x".repeat(301)]) expect(cleanPath(bad), bad).toBeNull();
    // a .. that stays inside normalizes away
    expect(cleanPath("a/b/../c.md")).toBe("a/c.md");
  });

  it("knows what is inside the folder, symlinks resolved", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "nook-ws-"));
    const ws = path.join(root, "ws");
    const outside = path.join(root, "secret");
    await mkdir(ws, { recursive: true });
    await mkdir(outside);
    await writeFile(path.join(outside, "key.txt"), "no");
    await symlink(outside, path.join(ws, "link"));
    expect(await insideWorkspace(ws, "notes.md", { write: true })).toBe(true);
    expect(await insideWorkspace(ws, path.join(ws, "a/new/file.md"), { write: true })).toBe(true);
    expect(await insideWorkspace(ws, "../secret/key.txt")).toBe(false);
    expect(await insideWorkspace(ws, path.join(outside, "key.txt"))).toBe(false);
    expect(await insideWorkspace(ws, "link/key.txt")).toBe(false); // through a symlink out
    expect(await insideWorkspace(ws, ".claude/settings.json", { write: true })).toBe(false);
    expect(await insideWorkspace(ws, ws)).toBe(true); // reading the folder itself (Glob, Grep)
    // the CLI hands over real paths (on macOS the temp folder /var/… is really /private/var/…)
    const real = await realpath(ws);
    expect(await insideWorkspace(ws, path.join(real, "講義/重點.md"), { write: true })).toBe(true);
    expect(await insideWorkspace(ws, path.join(real, "../secret/key.txt"))).toBe(false);
    expect(await insideWorkspace(ws, ws, { write: true })).toBe(false);
  });
});
