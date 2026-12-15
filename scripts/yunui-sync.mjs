#!/usr/bin/env node
/**
 * Keep the embedded YunUI (vendor/yunui) and the YunUI repo in step.
 *
 *   pnpm yunui:status   what changed here, and what changed in YunUI, since the last sync
 *   pnpm yunui:pull     bring YunUI's changes in (stops on a file changed on both sides)
 *   pnpm yunui:push     send the changes made here back to the YunUI repo (you commit there)
 *
 * Where the YunUI repo is: $YUNUI_DIR, else `localPath` in vendor/yunui/.upstream.json.
 * The fingerprint of every file at the last sync lives in .upstream.json too, so each side's
 * changes are told apart (a three-way check, without needing git on either side).
 * `--force` on pull takes YunUI's version of conflicting files.
 */
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const here = path.join(root, "vendor/yunui");
const metaFile = path.join(here, ".upstream.json");
const SKIP = new Set(["node_modules", "dist", ".DS_Store", ".upstream.json", ".gitignore"]);

const sha = async (file) =>
  createHash("sha256")
    .update(await readFile(file))
    .digest("hex");

/** every file under the mirrored paths, relative → fingerprint */
async function scan(base, paths) {
  const out = {};
  async function walk(rel) {
    const abs = path.join(base, rel);
    if (!existsSync(abs)) return;
    const entries = await readdir(abs, { withFileTypes: true }).catch(() => null);
    if (!entries) {
      out[rel] = await sha(abs);
      return;
    }
    for (const e of entries) if (!SKIP.has(e.name)) await walk(path.join(rel, e.name));
  }
  for (const p of paths) await walk(p);
  return out;
}

async function main() {
  const [cmd = "status", ...flags] = process.argv.slice(2);
  const meta = JSON.parse(await readFile(metaFile, "utf8"));
  const upstream = path.resolve(root, process.env.YUNUI_DIR ?? meta.localPath);
  const local = await scan(here, meta.paths);
  const base = meta.files;
  const changed = (a, b) => (a ?? null) !== (b ?? null);
  const localChanges = [...new Set([...Object.keys(local), ...Object.keys(base)])].filter((f) => changed(local[f], base[f])).sort();
  const haveUpstream = existsSync(path.join(upstream, "package.json"));
  const up = haveUpstream ? await scan(upstream, meta.paths) : null;
  const upChanges = up ? [...new Set([...Object.keys(up), ...Object.keys(base)])].filter((f) => changed(up[f], base[f])).sort() : [];
  const label = (f, side) => (side[f] === undefined ? "刪除" : base[f] === undefined ? "新增" : "修改");

  if (cmd === "status") {
    console.log(`上次同步：YunUI ${meta.commit.slice(0, 7)}（${meta.syncedAt}）`);
    console.log(localChanges.length ? `\nNook 這邊改了 ${localChanges.length} 個檔案（pnpm yunui:push 送回）：` : "\nNook 這邊沒有改動。");
    for (const f of localChanges) console.log(`  ${label(f, local)}  ${f}`);
    if (!up) return console.log(`\n找不到 YunUI repo（${upstream}）。設定 YUNUI_DIR 指到它。`);
    console.log(upChanges.length ? `\nYunUI 那邊改了 ${upChanges.length} 個檔案（pnpm yunui:pull 拿進來）：` : "\nYunUI 那邊沒有新改動。");
    for (const f of upChanges) console.log(`  ${label(f, up)}  ${f}`);
    const both = localChanges.filter((f) => upChanges.includes(f) && changed(local[f], up[f]));
    if (both.length) console.log(`\n⚠ 兩邊都改了（要手動合併）：\n${both.map((f) => `  ${f}`).join("\n")}`);
    return;
  }
  if (!up) {
    console.error(`找不到 YunUI repo（${upstream}）。設定 YUNUI_DIR 指到它，例如 YUNUI_DIR=../YunUI pnpm yunui:${cmd}`);
    process.exit(1);
  }

  const put = async (from, to, f, exists) => {
    if (!exists) return rm(path.join(to, f), { force: true });
    await mkdir(path.dirname(path.join(to, f)), { recursive: true });
    await copyFile(path.join(from, f), path.join(to, f));
  };
  const commitOf = () => {
    try {
      const head = execSync("git rev-parse HEAD", { cwd: upstream }).toString().trim();
      const dirty = execSync(`git status --porcelain -- ${meta.paths.join(" ")}`, { cwd: upstream })
        .toString()
        .trim();
      return dirty ? `${head}+working-tree` : head;
    } catch {
      return "unknown";
    }
  };

  if (cmd === "pull") {
    const conflicts = upChanges.filter((f) => localChanges.includes(f) && changed(local[f], up[f]));
    if (conflicts.length && !flags.includes("--force")) {
      console.error(`這些檔案兩邊都改了，先手動合併（或 --force 用 YunUI 的版本）：\n${conflicts.map((f) => `  ${f}`).join("\n")}`);
      process.exit(1);
    }
    for (const f of upChanges) if (!localChanges.includes(f) || conflicts.includes(f)) await put(upstream, here, f, up[f] !== undefined);
    // the new base is YunUI as it is now; files changed only here stay changed against it
    meta.files = up;
    meta.commit = commitOf();
    meta.syncedAt = new Date().toISOString().slice(0, 10);
    await writeFile(metaFile, JSON.stringify(meta, null, 2) + "\n");
    console.log(upChanges.length ? `拿進來 ${upChanges.length} 個檔案。跑 pnpm install（會重建 YunUI）再確認畫面。` : "YunUI 沒有新改動。");
    if (localChanges.length) console.log(`Nook 這邊還有 ${localChanges.length} 個檔案沒送回（pnpm yunui:push）。`);
    return;
  }

  if (cmd === "push") {
    const conflicts = localChanges.filter((f) => upChanges.includes(f) && changed(local[f], up[f]));
    if (conflicts.length) {
      console.error(`YunUI 那邊也改了這些檔案，先 pnpm yunui:pull 再合併：\n${conflicts.map((f) => `  ${f}`).join("\n")}`);
      process.exit(1);
    }
    for (const f of localChanges) {
      await put(here, upstream, f, local[f] !== undefined);
      if (local[f] === undefined) delete meta.files[f];
      else meta.files[f] = local[f];
    }
    await writeFile(metaFile, JSON.stringify(meta, null, 2) + "\n");
    console.log(localChanges.length ? `送回 ${localChanges.length} 個檔案到 ${upstream}。\n到那邊檢查（YunUI 的設計規範、pnpm test、pnpm build），再 commit。` : "Nook 這邊沒有改動要送回。");
    return;
  }
  console.error("用法：node scripts/yunui-sync.mjs status | pull [--force] | push");
  process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
