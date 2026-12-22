#!/usr/bin/env node
// Build or check a scene pack (see docs/scene-packs.md):
//   node scripts/scene-pack.mjs build <folder> <out.zip>   check the folder, then zip it
//   node scripts/scene-pack.mjs check <pack.zip>           run the same checks the site's import runs
// Needs Node 22.18 or newer (it reads the app's own TypeScript, so the checks are exactly the server's).
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import JSZip from "jszip";

// Node notes that the app's .ts files carry no "type" in package.json; that is expected here, so it stays quiet
const emit = process.emitWarning;
process.emitWarning = (w, ...rest) => (String(w?.message ?? w).includes("Module type of file") ? undefined : emit.call(process, w, ...rest));
const { PACK_LIMITS } = await import("../src/lib/scene-packs/limits.ts");
const { PackError, parsePackFiles, parsePackZip } = await import("../src/lib/scene-packs/pack.ts");
const { readZip } = await import("../src/lib/scene-packs/zip.ts");
const { SCENE_IDS, SOUND_IDS } = await import("../src/lib/agent/tool-specs.ts");

const opts = { reserved: new Set(SCENE_IDS), sounds: SOUND_IDS };
const [cmd, a, b] = process.argv.slice(2);
const kb = (n) => (n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`);

function usage() {
  console.error("usage:\n  node scripts/scene-pack.mjs build <folder> <out.zip>\n  node scripts/scene-pack.mjs check <pack.zip>");
  process.exit(2);
}

function report(pack, zipBytes) {
  console.log(`pack "${pack.name}": ${pack.scenes.length} scene${pack.scenes.length === 1 ? "" : "s"}${zipBytes ? `, ${kb(zipBytes)} zipped` : ""}`);
  let total = 0;
  for (const s of pack.scenes) {
    const size = s.files.reduce((n, f) => n + f.bytes.length, 0);
    total += size;
    console.log(`  ${s.def.id.padEnd(20)} ${s.def.names.en.padEnd(34)} ${String(s.files.length).padStart(2)} files ${kb(size).padStart(8)}`);
  }
  console.log(`  files in all ${kb(total)} of ${kb(PACK_LIMITS.totalBytes)} allowed; a file may be ${kb(PACK_LIMITS.fileBytes)}, a zip ${kb(PACK_LIMITS.zipBytes)}`);
}

function walk(dir, out = new Map()) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.set(relative(process.argv[3], p).split(sep).join("/"), new Uint8Array(readFileSync(p)));
  }
  return out;
}

try {
  if (cmd === "build" && a && b) {
    const files = walk(a);
    const pack = parsePackFiles(files, opts);
    const zip = new JSZip();
    // fixed dates, sorted names: the same folder always makes the same zip
    for (const name of [...files.keys()].sort()) zip.file(name, files.get(name), { date: new Date(Date.UTC(2020, 0, 1)), compression: "DEFLATE", compressionOptions: { level: 9 } });
    const bytes = await zip.generateAsync({ type: "uint8array" });
    // the zip is read back through the same reader the server uses
    readZip(bytes, { entries: PACK_LIMITS.entries, fileBytes: PACK_LIMITS.fileBytes, totalBytes: PACK_LIMITS.totalBytes, ratio: PACK_LIMITS.ratio });
    if (bytes.length > PACK_LIMITS.zipBytes) throw new PackError("fileTooBig", `the zip is ${kb(bytes.length)}, more than ${kb(PACK_LIMITS.zipBytes)}`);
    writeFileSync(b, bytes);
    report(pack, bytes.length);
    console.log(`wrote ${b}`);
  } else if (cmd === "check" && a) {
    const bytes = new Uint8Array(readFileSync(a));
    if (bytes.length > PACK_LIMITS.zipBytes) throw new PackError("fileTooBig", `the zip is ${kb(bytes.length)}, more than ${kb(PACK_LIMITS.zipBytes)}`);
    report(parsePackZip(bytes, opts), bytes.length);
    console.log("ok: the site would accept this pack");
  } else usage();
} catch (e) {
  if (e instanceof PackError) {
    console.error(`refused (${e.code}): ${e.detail}`);
    process.exit(1);
  }
  throw e;
}
