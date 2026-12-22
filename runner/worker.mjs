// One command, as the person's own system user: puts the files the site sent in place, runs the command in the workspace,
// and answers (on stdout, as JSON) with what it printed and which files changed.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

const OUTPUT = 60_000;
const FILE = 25 * 1024 * 1024;
const TOTAL = 200 * 1024 * 1024;
const MAX_FILES = 2000;
// what a build leaves around, not something the person keeps
const SKIP = new Set(["node_modules", "__pycache__", ".git", ".cache", ".claude", ".venv", "venv"]);

const { home, command, files, gone, ms } = JSON.parse(fs.readFileSync(0, "utf8"));
const work = path.join(home, "workspace");
for (const d of [work, path.join(home, "home"), path.join(home, "tmp")]) fs.mkdirSync(d, { recursive: true });

const inside = (p) => {
  const full = path.resolve(home, p);
  if (!full.startsWith(home + "/")) throw new Error(`outside: ${p}`);
  return full;
};
for (const p of gone) fs.rmSync(inside(p), { force: true });
for (const f of files) {
  const full = inside(f.path);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const bytes = Buffer.from(f.data, "base64");
  fs.writeFileSync(full, bytes);
  // a script that says what runs it can be run by its path, as it could where it came from
  if (bytes[0] === 0x23 && bytes[1] === 0x21) fs.chmodSync(full, 0o755);
}

function snapshot() {
  const out = new Map();
  const visit = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isSymbolicLink() || out.size >= MAX_FILES) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) visit(full);
      } else if (e.isFile()) {
        const s = fs.statSync(full);
        out.set(path.relative(work, full), `${s.size}:${s.mtimeMs}`);
      }
    }
  };
  visit(work);
  return out;
}

const before = snapshot();
let output = "";
let cut = 0;
const tail = [];
const hear = (d) => {
  // the start and the end are what say what happened
  const s = d.toString();
  if (output.length < OUTPUT / 2) {
    const room = OUTPUT / 2 - output.length;
    output += s.slice(0, room);
    if (s.length > room) tail.push(s.slice(room));
  } else tail.push(s);
  let n = tail.reduce((a, x) => a + x.length, 0);
  while (n > OUTPUT / 2 && tail.length > 1) {
    const x = tail.shift();
    n -= x.length;
    cut += x.length;
  }
};
let stopped = false;
let heard = 0;
// one real pipe for both outputs: they stay in the order they were written, and a script may open /dev/stderr itself
// (what Node gives a child is a socket, which can't be opened by name)
const fifo = path.join(home, "tmp", `.out-${process.pid}`);
execFileSync("mkfifo", [fifo]);
const readEnd = fs.openSync(fifo, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
const writeEnd = fs.openSync(fifo, fs.constants.O_WRONLY);
fs.unlinkSync(fifo);
new net.Socket({ fd: readEnd, readable: true, writable: false }).on("data", (d) => ((heard = Date.now()), hear(d))).on("error", () => {});
const code = await new Promise((ok) => {
  // limits for one person: processes, one file's size, open files; memory and CPU are the container's
  const c = spawn("/bin/bash", ["-c", `ulimit -u 1500 -f 409600 -n 4096 2>/dev/null; eval "$NOOK_COMMAND"`], {
    cwd: work,
    env: { ...process.env, NOOK_COMMAND: command },
    stdio: ["ignore", writeEnd, writeEnd],
    detached: true,
  });
  fs.closeSync(writeEnd);
  const timer = setTimeout(() => {
    stopped = true;
    try {
      process.kill(-c.pid, "SIGKILL");
    } catch {}
  }, ms);
  c.on("error", () => ok(127));
  // "exit", not "close": something left running in the background would hold the pipes open
  c.on("exit", (n) => {
    clearTimeout(timer);
    // the rest of what it printed may still be in the pipe
    const drained = () => (Date.now() - heard > 80 ? ok(n ?? 137) : setTimeout(drained, 40));
    setTimeout(drained, 100);
  });
});
const rest = tail.join("").slice(-OUTPUT / 2);
if (rest) output += `${cut ? `\n… (${cut} characters left out) …\n` : ""}${rest}`;

const after = snapshot();
const changed = [];
const tooBig = [];
let total = 0;
for (const [p, sig] of after) {
  if (before.get(p) === sig) continue;
  const size = Number(sig.split(":")[0]);
  if (size > FILE || (total += size) > TOTAL) {
    tooBig.push(p);
    continue;
  }
  changed.push({ path: p, data: fs.readFileSync(path.join(work, p)).toString("base64") });
}
const answer = JSON.stringify({ code, output, stopped, files: changed, gone: [...before.keys()].filter((p) => !after.has(p)), tooBig });
process.stdout.write(answer, () => process.exit(0));
