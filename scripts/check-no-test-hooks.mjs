#!/usr/bin/env node
/*
 * The browser tests drive the app through test hooks (window.__nook, a scripted nudge, the scheduler trigger, the
 * scripted model). Each is guarded where it is used by this exact expression, written inline:
 *
 *   process.env.NODE_ENV !== "production" || process.env.NOOK_E2E === "1"
 *
 * Both values are replaced at build time (NOOK_E2E through next.config `env`), so a normal production build folds the
 * guard to `false` and drops the code. It must stay inline: a constant imported from another module is not folded.
 *
 * This script checks a build made WITHOUT NOOK_E2E: none of the hooks may be in it.
 *   node scripts/check-no-test-hooks.mjs [distDir=.next]
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const dist = process.argv[2] ?? process.env.NEXT_DIST_DIR ?? ".next";
// (the scripted model's id may stay: every path to it is behind testModelOn(), which folds to false)
const MARKERS = ["window.__nook=", "__nookMusic", "__nookGraph", "x-nook-test-say"];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(js|mjs|cjs|html|json)$/.test(name) && !name.endsWith(".map") && !name.endsWith(".nft.json")) yield p;
  }
}

const found = [];
for (const sub of ["static", "server"]) {
  let root;
  try {
    root = join(dist, sub);
    statSync(root);
  } catch {
    continue;
  }
  for (const f of files(root)) {
    const text = readFileSync(f, "utf8");
    for (const m of MARKERS) if (text.includes(m)) found.push(`${f}: ${m}`);
  }
}
if (found.length) {
  console.error(`Test hooks found in the production build (${dist}). Guard them inline; see the header of this script.\n${found.join("\n")}`);
  process.exit(1);
}
console.log(`No test hooks in ${dist}.`);
