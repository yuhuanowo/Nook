#!/usr/bin/env node
/*
 * Draws every app icon from design/icon.svg (the only source; edit that, then run `pnpm icons`):
 * - public/icons/apple-touch-icon.png  180, full bleed — iOS, iPadOS and a Mac's Dock round it themselves
 * - public/icons/icon-192.png, icon-512.png  rounded (for platforms that show the icon as it is)
 * - public/icons/icon-maskable-512.png  the picture inside the safe zone (inner 80 %), sky to the edges
 * - src/app/favicon.ico  16, 32 and 48 (PNG frames)
 * Rendered by the Chromium Playwright already has, so the SVG's gradients and blurs come out as designed.
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const svg = fs.readFileSync(path.join(root, "design/icon.svg"), "utf8");

// the maskable one: everything but the sky, scaled to 80 % about the centre
const maskable = svg.replace(/(<rect width="1024" height="1024" fill="url\(#sky\)"\/>)([\s\S]*)(<\/svg>)/, '$1<g transform="translate(102.4 102.4) scale(0.8)">$2</g>$3');

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function draw(source, size, rounded) {
  await page.setViewportSize({ width: size, height: size });
  const body = source.replace("<svg ", `<svg width="${size}" height="${size}" `);
  const clip = rounded ? "clip-path: inset(0 round 22.5%);" : "";
  await page.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;${clip}">${body}</div></body></html>`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
const out = (p, buf) => (fs.writeFileSync(path.join(root, p), buf), console.log(p, buf.length));

out("public/icons/apple-touch-icon.png", await draw(svg, 180, false));
out("public/icons/icon-192.png", await draw(svg, 192, true));
out("public/icons/icon-512.png", await draw(svg, 512, true));
out("public/icons/icon-maskable-512.png", await draw(maskable, 512, false));

// favicon.ico: a directory of PNG frames
const frames = [];
for (const s of [16, 32, 48]) frames.push({ s, png: await draw(svg, s, true) });
const head = Buffer.alloc(6 + 16 * frames.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(frames.length, 4);
let offset = head.length;
frames.forEach(({ s, png }, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s, e);
  head.writeUInt8(s, e + 1);
  head.writeUInt16LE(1, e + 4); // planes
  head.writeUInt16LE(32, e + 6); // bits per pixel
  head.writeUInt32LE(png.length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += png.length;
});
out("src/app/favicon.ico", Buffer.concat([head, ...frames.map((f) => f.png)]));
await browser.close();
