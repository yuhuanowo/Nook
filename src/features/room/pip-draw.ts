"use client";

import { formatTimer, readingMs, useTimer } from "@/features/timer/store";
import { phaseLabel } from "@/features/room/copy";
import { useRoomPrefs } from "@/features/room/store";
import { tr } from "@/i18n/translator";

/*
 * What the picture-in-picture window shows, drawn on a canvas so the same picture serves both kinds of PiP:
 * Safari (iPhone, iPad, Mac) only floats a <video>, so the canvas is streamed into one; Chrome's Document PiP
 * puts the canvas in its own small window. The room's scene, softened and dimmed, behind the clock in the face
 * the room uses, the phase, and how far along it is in the room's accent.
 */

const FONT_CLASS = { pixel: "font-clock-pixel", sono: "font-clock-sono", geist: "font-clock-geist", courier: "font-clock-courier", wenkai: "font-clock-wenkai" } as const;

/** The resolved font stack of the room's clock face (the CSS variables behind it only resolve on an element). */
function clockFamily(): string {
  const probe = document.createElement("span");
  probe.className = FONT_CLASS[useRoomPrefs.getState().clockFont] ?? FONT_CLASS.geist;
  probe.style.cssText = "position:absolute;visibility:hidden";
  document.body.appendChild(probe);
  const family = getComputedStyle(probe).fontFamily;
  probe.remove();
  return family || "system-ui, sans-serif";
}

function accent(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--accent-solid-strong").trim();
  return v || "#8fb4ff";
}

/** A tiny copy of the scene (a 2D canvas; a WebGL one may read back empty), upscaled later into a soft blur. */
function snapshotScene(into: HTMLCanvasElement): boolean {
  const scene = Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas")).find((c) => c.width > 200 && c !== into && !c.dataset.pip);
  const x = into.getContext("2d", { willReadFrequently: true });
  if (!scene || !x) return false;
  try {
    x.drawImage(scene, 0, 0, into.width, into.height);
    const d = x.getImageData(0, 0, into.width, into.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) lit += d[i] + d[i + 1] + d[i + 2];
    return lit > 0; // all black: a WebGL canvas that kept nothing to read
  } catch {
    return false;
  }
}

const canFilter = typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;
const steps: HTMLCanvasElement[] = [];

/**
 * The tiny scene, spread over the window as a soft blur: a real blur where the canvas has filters (Chrome); in
 * Safari, which has none, by doubling it a few times (each step smooths what the last left), so no blocks show.
 */
function drawSoft(ctx: CanvasRenderingContext2D, thumb: HTMLCanvasElement, w: number, h: number) {
  if (canFilter) {
    ctx.filter = `blur(${Math.round(Math.min(w, h) / 40)}px)`;
    ctx.drawImage(thumb, -w * 0.08, -h * 0.08, w * 1.16, h * 1.16);
    ctx.filter = "none";
    return;
  }
  let src: HTMLCanvasElement = thumb;
  for (let i = 0; i < 3; i++) {
    const c = (steps[i] ??= document.createElement("canvas"));
    c.width = src.width * 2;
    c.height = src.height * 2;
    const x = c.getContext("2d")!;
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "high";
    x.drawImage(src, 0, 0, c.width, c.height);
    // and a box blur by hand: the step laid over itself, shifted a pixel each way
    x.globalAlpha = 0.5;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      x.drawImage(c, dx, dy);
    x.globalAlpha = 1;
    src = c;
  }
  ctx.drawImage(src, -w * 0.05, -h * 0.05, w * 1.1, h * 1.1);
}

export function createPipPainter(canvas: HTMLCanvasElement) {
  canvas.dataset.pip = "1";
  const ctx = canvas.getContext("2d")!;
  const thumb = document.createElement("canvas");
  thumb.width = 32;
  thumb.height = 18;
  let hasScene = false;
  let family = clockFamily();
  let tint = accent();
  let lastLook = 0;

  return function paint() {
    const now = performance.now();
    // the scene and the room's look change slowly: refresh them every few seconds, not every frame
    if (now - lastLook > 3000) {
      lastLook = now;
      hasScene = snapshotScene(thumb);
      family = clockFamily();
      tint = accent();
    }
    const { width: w, height: h } = canvas;
    const s = useTimer.getState();
    const up = s.mode === "stopwatch";
    const left = readingMs(s);
    const running = s.status === "running";

    // backdrop: the scene, blurred by scaling a tiny copy up, then dimmed so the numbers read
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (hasScene) drawSoft(ctx, thumb, w, h);
    else {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#14161f");
      g.addColorStop(1, "#07080c");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "rgba(6,7,10,.38)");
    shade.addColorStop(1, "rgba(6,7,10,.72)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);

    const u = Math.min(w / 16, h / 9); // one ninth of the height of a 16:9 window
    const pad = u * 0.9;

    // the phase, and a dot in the accent while it runs
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = `600 ${Math.round(u * 0.62)}px ${getComputedStyle(document.body).fontFamily}`;
    const label = phaseLabel(s.phase) + (s.status === "paused" ? ` · ${tr("room")("pip.paused")}` : "");
    ctx.fillStyle = running ? tint : "rgba(255,255,255,.45)";
    ctx.beginPath();
    ctx.arc(pad + u * 0.18, pad + u * 0.3, u * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.78)";
    ctx.fillText(label, pad + u * 0.55, pad + u * 0.32);

    // the clock
    ctx.textAlign = "center";
    ctx.fillStyle = running ? "#fff" : "rgba(255,255,255,.7)";
    ctx.font = `600 ${Math.round(Math.min(h * 0.4, w * 0.22))}px ${family}`;
    ctx.shadowColor = "rgba(0,0,0,.35)";
    ctx.shadowBlur = u * 0.4;
    ctx.fillText(formatTimer(left, up), w / 2, h * 0.53);
    ctx.shadowBlur = 0;

    // how far along, as a thin bar along the bottom
    if (!up) {
      const total = s.minutes[s.phase] * 60_000;
      const done = total > 0 ? Math.max(0, Math.min(1, 1 - left / total)) : 0;
      const bw = w - pad * 2;
      const by = h - pad - u * 0.1;
      const r = u * 0.09;
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ctx.beginPath();
      ctx.roundRect(pad, by - r, bw, r * 2, r);
      ctx.fill();
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.roundRect(pad, by - r, Math.max(r * 2, bw * done), r * 2, r);
      ctx.fill();
    }
  };
}
