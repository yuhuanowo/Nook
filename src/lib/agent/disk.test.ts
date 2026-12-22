import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { removeSessionFiles, sweepAgentDisk } from "./disk";

let root: string;
const proj = () => path.join(root, "projects", "-some-project");
beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "");
  root = mkdtempSync(path.join(tmpdir(), "nook-disk-"));
  mkdirSync(proj(), { recursive: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const ID = "0b9f6c1e-1111-4222-8333-444455556666";
const age = (p: string, ms: number) => utimesSync(p, new Date(Date.now() - ms), new Date(Date.now() - ms));

describe("the CLI's copies of a transcript", () => {
  it("removeSessionFiles takes the file and the subagent folder of that session only", async () => {
    writeFileSync(path.join(proj(), `${ID}.jsonl`), "{}");
    mkdirSync(path.join(proj(), ID, "subagents"), { recursive: true });
    writeFileSync(path.join(proj(), ID, "subagents", "agent-1.jsonl"), "{}");
    writeFileSync(path.join(proj(), "other-session-id.jsonl"), "{}");
    await removeSessionFiles(ID, root);
    expect(existsSync(path.join(proj(), `${ID}.jsonl`))).toBe(false);
    expect(existsSync(path.join(proj(), ID))).toBe(false);
    expect(existsSync(path.join(proj(), "other-session-id.jsonl"))).toBe(true);
  });

  it("never follows an id that is a path", async () => {
    writeFileSync(path.join(root, "keep.txt"), "x");
    await removeSessionFiles("../../keep.txt", root);
    await removeSessionFiles("..", root);
    expect(existsSync(path.join(root, "keep.txt"))).toBe(true);
  });

  it("the start-up sweep drops what is older than a day, keeps what is newer", async () => {
    const old = path.join(proj(), "old.jsonl");
    const fresh = path.join(proj(), "fresh.jsonl");
    const oldDir = path.join(proj(), "old-dir");
    writeFileSync(old, "{}");
    writeFileSync(fresh, "{}");
    mkdirSync(oldDir);
    age(old, 25 * 3600_000);
    age(oldDir, 30 * 3600_000);
    expect(await sweepAgentDisk(24 * 3600_000, root)).toBe(2);
    expect(existsSync(old)).toBe(false);
    expect(existsSync(oldDir)).toBe(false);
    expect(existsSync(fresh)).toBe(true);
  });
});
