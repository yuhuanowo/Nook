import "server-only";
import { readFile, realpath, rm, stat, utimes, writeFile, mkdir } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { cleanPath, insideWorkspace, walk } from "./workspace";

/*
 * A real shell for the companion: Bash, Python, Node and a browser, as in Claude Code — in a container of its own
 * (runner/), never on this server. The runner has no secrets, no database and no network; each person's commands run as
 * a system user of their own, in a folder at the same path as their workspace here, so the paths a skill names work.
 * Files changed here are sent along with the next command and what the command changed comes back into the workspace.
 *
 *   NOOK_RUNNER=unix:/run/nook/runner.sock     (or http://host:port with NOOK_RUNNER_TOKEN, for development)
 *
 * Without it there is no shell, and the companion is told so.
 */

export const sandboxOn = () => !!process.env.NOOK_RUNNER;

export interface ShellResult {
  code: number;
  output: string;
  /** ended by the time limit (or the memory limit) */
  stopped: boolean;
  /** workspace files the command wrote or removed */
  changed: string[];
  gone: string[];
  /** written, but over the size a workspace keeps */
  tooBig: string[];
}

interface Answer {
  boot: string;
  error?: string;
  code: number;
  output: string;
  stopped: boolean;
  files: { path: string; data: string }[];
  gone: string[];
  tooBig?: string[];
}

const g = globalThis as { __nookSandbox?: { boot: string; sent: Map<string, Map<string, string>>; line: Map<string, Promise<unknown>> } };
const state = (g.__nookSandbox ??= { boot: "", sent: new Map(), line: new Map() });

function post(body: unknown, timeoutMs: number): Promise<{ status: number; body: Answer }> {
  const at = process.env.NOOK_RUNNER!;
  const data = JSON.stringify(body);
  const headers = {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(data),
    ...(process.env.NOOK_RUNNER_TOKEN ? { authorization: `Bearer ${process.env.NOOK_RUNNER_TOKEN}` } : {}),
  };
  const url = at.startsWith("unix:") ? null : new URL("/run", at);
  return new Promise((resolve, reject) => {
    const req = http.request(
      url ? { hostname: url.hostname, port: url.port, path: url.pathname, method: "POST", headers } : { socketPath: at.slice("unix:".length), path: "/run", method: "POST", headers },
      (res) => {
        const parts: Buffer[] = [];
        res.on("data", (d: Buffer) => parts.push(d));
        res.on("error", reject);
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(parts).toString()) as Answer });
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    // waiting for a free place, the command itself, and the files both ways
    req.setTimeout(timeoutMs + 5 * 60_000, () => req.destroy(new Error("the sandbox did not answer")));
    req.on("error", reject);
    req.end(data);
  });
}

/** Everything the command may need: the workspace, and the person's skills next to it. path (from home) → size and time */
async function here(home: string) {
  const out = new Map<string, string>();
  for (const dir of ["workspace", "plugin"]) for (const [p, s] of await walk(path.join(/* turbopackIgnore: true */ home, dir))) out.set(`${dir}/${p}`, `${s.size}:${s.mtime}`);
  return out;
}

/** Run one command in the person's workspace (`dir`). Commands of one person wait for each other. */
export function shell(dir: string, command: string, timeoutMs = 120_000): Promise<ShellResult> {
  const before = state.line.get(dir) ?? Promise.resolve();
  const mine = before.catch(() => {}).then(() => runOnce(dir, command, timeoutMs));
  state.line.set(dir, mine);
  return mine.finally(() => {
    if (state.line.get(dir) === mine) state.line.delete(dir);
  });
}

async function runOnce(dir: string, command: string, timeoutMs: number): Promise<ShellResult> {
  const home = path.dirname(await realpath(/* turbopackIgnore: true */ dir));
  const now = await here(home);
  const ask = async (fresh: boolean) => {
    const sent = fresh ? new Map<string, string>() : (state.sent.get(home) ?? new Map<string, string>());
    const files: { path: string; data: string }[] = [];
    for (const [p, sig] of now) if (sent.get(p) !== sig) files.push({ path: p, data: (await readFile(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ home, p))).toString("base64") });
    return post({ home, command, timeoutMs, boot: fresh ? "" : state.boot, fresh, files, gone: [...sent.keys()].filter((p) => !now.has(p)) }, timeoutMs);
  };
  let r = await ask(!state.sent.has(home));
  // the sandbox started again, or tidied this folder away: everything goes over once more
  if (r.status === 409) r = await ask(true);
  if (r.status !== 200) throw new Error(`the sandbox refused (${r.status} ${r.body.error ?? ""})`);
  if (state.boot !== r.body.boot) {
    state.boot = r.body.boot;
    state.sent.clear();
  }

  // what comes back is someone's program talking: every path is checked again before it touches this disk
  const changed: string[] = [];
  for (const f of r.body.files) {
    const p = cleanPath(f.path);
    const full = p && path.join(/* turbopackIgnore: true */ home, "workspace", p);
    if (!p || !full || !(await insideWorkspace(path.join(/* turbopackIgnore: true */ home, "workspace"), full, { write: true }))) continue;
    await mkdir(/* turbopackIgnore: true */ path.dirname(full), { recursive: true });
    await writeFile(/* turbopackIgnore: true */ full, Buffer.from(f.data, "base64"));
    // a time of its own (whole seconds survive every disk), so the next command knows it is already over there
    const at = Math.floor(Date.now() / 1000);
    await utimes(/* turbopackIgnore: true */ full, at, at);
    now.set(`workspace/${p}`, `${(await stat(/* turbopackIgnore: true */ full)).size}:${at * 1000}`);
    changed.push(p);
  }
  const gone: string[] = [];
  for (const f of r.body.gone) {
    const p = cleanPath(f);
    if (!p || !now.has(`workspace/${p}`)) continue;
    await rm(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ home, "workspace", p), { force: true });
    now.delete(`workspace/${p}`);
    gone.push(p);
  }
  state.sent.set(home, now);
  return { code: r.body.code, output: r.body.output, stopped: r.body.stopped, changed, gone, tooBig: r.body.tooBig ?? [] };
}
