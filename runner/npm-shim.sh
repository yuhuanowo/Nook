#!/bin/sh
# `npm install` without a network: link the packages this sandbox comes with, and say which ones it doesn't have.
case "$1" in
  install | i | ci | add)
    shift
    [ -e node_modules ] || ln -s /opt/npm-tools/node_modules node_modules
    node - "$@" <<'JS'
const fs = require("fs");
let want = process.argv.slice(2).filter((a) => !a.startsWith("-")).map((a) => a.replace(/(.)@[^/]*$/, "$1"));
if (!want.length)
  try {
    const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
    want = Object.keys({ ...p.dependencies, ...p.devDependencies });
  } catch {}
const missing = want.filter((n) => !fs.existsSync(`node_modules/${n}/package.json`));
if (missing.length) {
  console.error(`This sandbox has no network. Not available: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`linked ${want.length} packages (already in this sandbox)`);
JS
    ;;
  *) exec /usr/local/bin/npm "$@" ;;
esac
