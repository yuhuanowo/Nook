import type { GradientShader } from "./presets";
import { fragmentFor } from "./shaders";

/**
 * Draws one generated backdrop with WebGL 1 (one full-screen triangle, the preset's
 * fragment shader).
 *
 * - Full resolution in CSS pixels. If the GPU can't keep up (under ~40 fps over two
 *   seconds), it steps down to 75 %, 55 %, then 40 % and is stretched smoothly; the shaders
 *   dither and add grain, so even a scaled picture doesn't band or stripe.
 * - At most ~30 frames a second (the motion is slow), stopped when the tab is hidden.
 *   With motion off it draws a single frame and only redraws when something changes.
 * - It measures how bright the picture really is (a few pixels read back every few
 *   seconds), so StandBy's glass and the shade behind the clock follow what's on screen.
 */
const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const UNIFORMS = ["R", "T", "RAIN", "DIM", "P0", "P1", "P2", "P3", "P4", "P5"] as const;

export interface GradientInput {
  shader: GradientShader;
  /** six OKLab stops */
  palette: [number, number, number][];
  speed: number;
  /** 0..1 rain outside */
  rain: number;
  /** overall multiplier (a little dimmer at night) */
  dim: number;
  /** animate (false: one still frame) */
  moving: boolean;
}

export interface Brightness {
  /** mean perceived brightness 0..1 of the whole picture */
  all: number;
  /** behind the clock (the middle of the screen) */
  centre: number;
}

const SCALES = [1, 0.75, 0.55, 0.4];

export class GradientRenderer {
  private gl: WebGLRenderingContext;
  private programs = new Map<GradientShader, { prog: WebGLProgram; loc: Record<string, WebGLUniformLocation | null> }>();
  private raf = 0;
  private last = 0;
  private time = 0;
  private input: GradientInput | null = null;
  private cssW = 0;
  private cssH = 0;
  private level = 0;
  private frames: number[] = [];
  /** measuring starts after this (a start or a new preset: compiling and the switch itself are slow) */
  private warmUntil = 0;
  private slowWindows = 0;
  private measureAt = 0;
  /** frames drawn per second, measured (shown as data-fps on the canvas) */
  fps = 0;
  onBrightness: ((b: Brightness) => void) | null = null;

  /** null when WebGL isn't available (the caller keeps the CSS picture) */
  static create(canvas: HTMLCanvasElement, opts: { preserve?: boolean } = {}): GradientRenderer | null {
    const gl = canvas.getContext("webgl", { antialias: false, depth: false, stencil: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: !!opts.preserve });
    if (!gl) return null;
    try {
      return new GradientRenderer(canvas, gl);
    } catch (e) {
      console.warn("[nook gradient] WebGL setup failed, showing the still picture", e);
      return null;
    }
  }

  private constructor(
    private canvas: HTMLCanvasElement,
    gl: WebGLRenderingContext,
  ) {
    this.gl = gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    // a stable start per page load, so a still frame is always the same picture
    this.time = 40;
  }

  private program(shader: GradientShader) {
    const have = this.programs.get(shader);
    if (have) return have;
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${shader}: ${gl.getShaderInfoLog(s) ?? "compile"}`);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fragmentFor(shader)));
    gl.bindAttribLocation(prog, 0, "a");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
    const loc: Record<string, WebGLUniformLocation | null> = {};
    for (const u of UNIFORMS) loc[u] = gl.getUniformLocation(prog, u);
    const entry = { prog, loc };
    this.programs.set(shader, entry);
    return entry;
  }

  /** compile now (throws if this GPU can't run it) */
  prepare(shader: GradientShader) {
    this.program(shader);
  }

  /** CSS size of the area to fill */
  resize(width: number, height: number) {
    this.cssW = width;
    this.cssH = height;
    this.applySize();
    this.draw();
  }

  private applySize() {
    const s = SCALES[this.level];
    this.canvas.width = Math.max(2, Math.round(this.cssW * s));
    this.canvas.height = Math.max(2, Math.round(this.cssH * s));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  set(input: GradientInput) {
    const wasMoving = this.input?.moving;
    if (input.shader !== this.input?.shader) this.warmUntil = performance.now() + 2500;
    this.input = input;
    this.measureAt = 0;
    if (input.moving && !wasMoving) this.start();
    if (!input.moving) {
      this.stop();
      this.draw();
    }
  }

  start() {
    if (this.raf || !this.input?.moving) return;
    this.last = performance.now();
    this.frames = [];
    this.warmUntil = Math.max(this.warmUntil, this.last + 2500);
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = now - this.last;
      if (dt < 32) return; // ~30 fps is plenty for something this slow
      this.last = now;
      this.time += Math.min(dt, 100) / 1000;
      const t0 = performance.now();
      this.draw();
      this.track(now, performance.now() - t0);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** count frames; step the resolution down when the GPU can't keep ~30 fps */
  private track(now: number, _cost: number) {
    if (now < this.warmUntil) return;
    this.frames.push(now);
    while (this.frames.length && now - this.frames[0] > 2000) this.frames.shift();
    if (this.frames.length >= 2) {
      this.fps = Math.round(((this.frames.length - 1) * 1000) / (now - this.frames[0]));
      this.canvas.dataset.fps = String(this.fps);
      this.canvas.dataset.scale = String(SCALES[this.level]);
    }
    // two full windows in a row under 24 fps (we ask for ~30): the GPU is the limit, draw fewer pixels
    if (now - (this.frames[0] ?? now) > 1900) {
      this.slowWindows = this.fps < 24 ? this.slowWindows + 1 : 0;
      this.frames = [];
      if (this.slowWindows >= 2 && this.level < SCALES.length - 1) {
        this.level++;
        this.slowWindows = 0;
        this.applySize();
        // resizing clears the canvas: paint again now, never show a black frame
        this.draw();
      }
    }
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  draw() {
    const i = this.input;
    if (!i || !this.cssW) return;
    const gl = this.gl;
    const { prog, loc } = this.program(i.shader);
    gl.useProgram(prog);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(loc.R, this.canvas.width, this.canvas.height);
    gl.uniform1f(loc.T, this.time * i.speed);
    gl.uniform1f(loc.RAIN, i.rain);
    gl.uniform1f(loc.DIM, i.dim);
    i.palette.forEach((c, k) => gl.uniform3f(loc[`P${k}`], c[0], c[1], c[2]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const now = performance.now();
    if (this.onBrightness && now > this.measureAt) {
      this.measureAt = now + 4000;
      this.onBrightness(this.measure());
    }
  }

  /** read a 9×6 grid of pixels (right after drawing, before the buffer is cleared) */
  private measure(): Brightness {
    const gl = this.gl;
    const px = new Uint8Array(4);
    let all = 0;
    let n = 0;
    let centre = 0;
    let m = 0;
    for (let gy = 0; gy < 6; gy++)
      for (let gx = 0; gx < 9; gx++) {
        const x = Math.floor(((gx + 0.5) / 9) * this.canvas.width);
        const y = Math.floor(((gy + 0.5) / 6) * this.canvas.height);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const l = (0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255;
        all += l;
        n++;
        if (gx >= 2 && gx <= 6 && gy >= 2 && gy <= 3) {
          centre += l;
          m++;
        }
      }
    return { all: all / n, centre: centre / m };
  }

  dispose() {
    this.stop();
    this.input = null;
    this.onBrightness = null;
  }
}

/* ---------- thumbnails: the real shader, one still frame each, drawn once ---------- */

const thumbs = new Map<string, string>();
let thumbCanvas: HTMLCanvasElement | null = null;
let thumbRenderer: GradientRenderer | null | undefined;

/** A data URL of the preset as it really looks (null without WebGL). Cached per palette. */
export function renderThumb(key: string, input: Omit<GradientInput, "moving" | "rain" | "dim">): string | null {
  const have = thumbs.get(key);
  if (have) return have;
  if (typeof document === "undefined") return null;
  if (thumbRenderer === undefined) {
    thumbCanvas = document.createElement("canvas");
    thumbRenderer = GradientRenderer.create(thumbCanvas, { preserve: true });
  }
  if (!thumbRenderer || !thumbCanvas) return null;
  try {
    thumbRenderer.set({ ...input, moving: false, rain: 0, dim: 1 });
    thumbRenderer.resize(384, 216);
    const url = thumbCanvas.toDataURL("image/jpeg", 0.86);
    thumbs.set(key, url);
    return url;
  } catch {
    return null;
  }
}
