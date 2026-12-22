// The sandbox's door: takes one command for one person's workspace, runs it as a system user of their own, and gives back
// what it printed and the files it changed. Root only opens the door: files and commands are handled by worker.mjs, which
// runs as that user, so a symlink somebody made can't lead root (or anyone else) anywhere.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const SOCKET = process.env.RUNNER_SOCKET ?? "/run/nook/runner.sock";
const PORT = Number(process.env.RUNNER_PORT || 0); // development only: a TCP port instead of the socket
const TOKEN = process.env.RUNNER_TOKEN ?? "";
const SOCKET_GID = Number(process.env.RUNNER_SOCKET_GID || 1001); // the site's group
const MAX_BODY = 320 * 1024 * 1024;
const MAX_AT_ONCE = Number(process.env.RUNNER_AT_ONCE || 3);
const IDLE_MS = 2 * 60 * 60_000;
// a new id each start: the site then sends every file again
const boot = randomUUID();

/** <root>/(users|guests)/<24 hex>: the only folders this serves. The number is the person, and their system user. */
const HOME = /^(\/[A-Za-z0-9_./-]{1,300})\/(users|guests)\/([0-9a-f]{24})$/;
const uidOf = (slug) => 100_000 + parseInt(slug.slice(0, 7), 16);

const homes = new Map(); // home → { uid, at, busy }
let running = 0;
const waiting = [];
const slot = () => (running < MAX_AT_ONCE ? (running++, Promise.resolve()) : new Promise((ok) => waiting.push(ok)));
const free = () => (waiting.length ? waiting.shift()() : running--);

function killAll(uid) {
  for (const p of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(p)) continue;
    try {
      if (fs.statSync(`/proc/${p}`).uid === uid) process.kill(Number(p), "SIGKILL");
    } catch {}
  }
}

function openHome(home, uid) {
  fs.mkdirSync(path.dirname(home), { recursive: true, mode: 0o711 });
  // whatever was there before this start belongs to no one now
  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(home, { mode: 0o700 });
  fs.chownSync(home, uid, uid);
}

async function run(req) {
  const m = HOME.exec(req.home ?? "");
  if (!m || m[1].split("/").includes("..") || typeof req.command !== "string" || req.command.length > 100_000) return { status: 400, body: { error: "bad request" } };
  const uid = uidOf(m[3]);
  let h = homes.get(req.home);
  if (req.boot !== boot || !h) {
    if (!req.fresh) return { status: 409, body: { boot } };
    if (h?.busy) return { status: 423, body: { error: "busy" } };
    openHome(req.home, uid);
    homes.set(req.home, (h = { uid, at: Date.now(), busy: false }));
  }
  if (h.busy) return { status: 423, body: { error: "busy" } };
  h.busy = true;
  await slot();
  try {
    const ms = Math.min(600_000, Math.max(1000, Number(req.timeoutMs) || 120_000));
    const child = spawn(process.execPath, ["/opt/runner/worker.mjs"], {
      uid,
      gid: uid,
      cwd: req.home,
      detached: true,
      env: {
        PATH: "/opt/shims:/usr/local/bin:/usr/bin:/bin:/opt/npm-tools/node_modules/.bin",
        HOME: `${req.home}/home`,
        TMPDIR: `${req.home}/tmp`,
        LANG: "C.UTF-8",
        PLAYWRIGHT_BROWSERS_PATH: "/opt/browsers",
        NODE_PATH: "/opt/npm-tools/node_modules",
        PIP_BREAK_SYSTEM_PACKAGES: "1",
        MPLCONFIGDIR: `${req.home}/tmp/mpl`,
        PYTHONUNBUFFERED: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const out = [];
    let size = 0;
    child.stdout.on("data", (d) => ((size += d.length) <= MAX_BODY ? out.push(d) : child.kill("SIGKILL")));
    child.stderr.on("data", (d) => console.error("[worker]", String(d).slice(0, 500)));
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ home: req.home, command: req.command, files: req.files ?? [], gone: req.gone ?? [], ms }));
    // the worker ends its command at `ms`; this is for a worker that itself was stopped or stuck
    const last = setTimeout(() => killAll(uid), ms + 60_000);
    await new Promise((ok) => child.on("close", ok).on("error", ok));
    clearTimeout(last);
    let r = null;
    try {
      r = JSON.parse(Buffer.concat(out).toString());
    } catch {}
    return r ? { status: 200, body: { boot, ...r } } : { status: 200, body: { boot, code: 137, output: "", stopped: true, files: [], gone: [] } };
  } finally {
    killAll(uid); // nothing it started stays behind
    h.busy = false;
    h.at = Date.now();
    free();
  }
}

setInterval(() => {
  for (const [home, h] of homes)
    if (!h.busy && Date.now() - h.at > IDLE_MS) {
      fs.rmSync(home, { recursive: true, force: true });
      homes.delete(home);
    }
}, 60_000);

const server = http.createServer((req, res) => {
  const send = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { error: "unauthorized" });
  if (req.method === "GET" && req.url === "/health") return send(200, { ok: true, boot });
  if (req.method !== "POST" || req.url !== "/run") return send(404, { error: "not found" });
  const parts = [];
  let size = 0;
  req.on("data", (d) => ((size += d.length) <= MAX_BODY ? parts.push(d) : req.destroy()));
  req.on("end", () => {
    let body;
    try {
      body = JSON.parse(Buffer.concat(parts).toString());
    } catch {
      return send(400, { error: "bad request" });
    }
    run(body).then(
      (r) => send(r.status, r.body),
      (e) => (console.error(e), send(500, { error: "runner failed" })),
    );
  });
});
server.requestTimeout = 0;
if (PORT) {
  if (!TOKEN) throw new Error("RUNNER_PORT needs RUNNER_TOKEN");
  server.listen(PORT, "0.0.0.0", () => console.log(`[runner] on port ${PORT}`));
} else {
  fs.mkdirSync(path.dirname(SOCKET), { recursive: true });
  fs.rmSync(SOCKET, { force: true });
  // only the site's group may enter: the people's own users in here can't reach the door
  fs.chownSync(path.dirname(SOCKET), 0, SOCKET_GID);
  fs.chmodSync(path.dirname(SOCKET), 0o750);
  server.listen(SOCKET, () => {
    fs.chownSync(SOCKET, 0, SOCKET_GID);
    fs.chmodSync(SOCKET, 0o660);
    console.log(`[runner] on ${SOCKET}`);
  });
}
