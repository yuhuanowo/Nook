import { skyLight, type SkyLight } from "./light";
import type { SpriteScene } from "./types";

interface PlayerInput {
  /** 0..1 visual rain (weather ∪ rain slider) */
  rain: number;
  /** candle / lamp on */
  light: boolean;
  /** -0.5..0.5 pointer offset for parallax */
  px: number;
  py: number;
  /** the sun's altitude in degrees where you are (from the real time and place, or the chosen hour) */
  sunAlt: number;
}

interface Viewport {
  /** css px */
  width: number;
  height: number;
  dpr: number;
}

/** Where the native scene lands on screen (css px) — used to pin hotspots. */
export interface Placement {
  scale: number; // css px per native px
  offsetX: number;
  offsetY: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Plays a layered Aseprite scene: composites the layers at native resolution
 * with their blend modes, then scales up with nearest-neighbour.
 */
export class SpritePlayer {
  private images = new Map<string, HTMLImageElement>();
  private native: HTMLCanvasElement;
  private nctx: CanvasRenderingContext2D;
  private ctx: CanvasRenderingContext2D;
  private frame: number;
  private thunderFrame = -1;
  private acc = 0;
  private last = 0;
  private raf = 0;
  private lightLevel = 1;
  private rainLevel = 0;
  /** the sky light actually drawn: each part eases toward the target, so a time jump becomes a dusk, not a cut */
  private light: SkyLight | null = null;
  private sinceDraw = 0;
  private parallax = { x: 0, y: 0 };
  private input: PlayerInput = { rain: 0, light: true, px: 0, py: 0, sunAlt: 45 };
  private vp: Viewport = { width: 1, height: 1, dpr: 1 };
  placement: Placement = { scale: 1, offsetX: 0, offsetY: 0 };
  ready = false;
  /** margin in native px so parallax never reveals the edge */
  private readonly pad = 2;
  private readonly hasRainLayers: boolean;
  private drops: { x: number; y: number; v: number; l: number }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private scene: SpriteScene,
    private onPlacement?: (p: Placement) => void,
  ) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.native = document.createElement("canvas");
    this.native.width = scene.width;
    this.native.height = scene.height;
    this.nctx = this.native.getContext("2d")!;
    this.frame = scene.loop[0];
    this.hasRainLayers = scene.layers.some((l) => l.rain);
  }

  /** 1px diagonal streaks at native resolution; count follows rain level. */
  private drawRain(n: CanvasRenderingContext2D) {
    const { width: w, height: h } = this.scene;
    const want = Math.round(this.rainLevel * w * 0.9);
    while (this.drops.length < want) this.drops.push({ x: Math.random() * (w + 40), y: Math.random() * h, v: 5 + Math.random() * 4, l: 2 + Math.floor(Math.random() * 3) });
    if (this.drops.length > want) this.drops.length = want;
    n.globalCompositeOperation = "source-over";
    n.fillStyle = "rgba(214,226,255,0.55)";
    for (const d of this.drops) {
      d.y += d.v;
      d.x -= d.v * 0.35;
      if (d.y > h) {
        d.y = -d.l;
        d.x = Math.random() * (w + 40);
      }
      for (let k = 0; k < d.l; k++) n.fillRect(Math.round(d.x + k * 0.35), Math.round(d.y - k), 1, 1);
    }
  }

  async load() {
    await Promise.all(
      this.scene.layers.map(
        (l) =>
          new Promise<void>((resolve, reject) => {
            const img = new Image();
            img.decoding = "async";
            img.onload = () => resolve();
            img.onerror = () => reject(new Error(`failed to load ${l.src}`));
            img.src = l.src;
            this.images.set(l.id, img);
          }),
      ),
    );
    this.ready = true;
  }

  /** The daylight being drawn right now (eased), so the type can change with the picture. */
  get daylightNow() {
    return (this.light ?? skyLight(this.input.sunAlt)).day;
  }

  /** Redraw drawn rain this many ms apart (30 fps by default; a weak machine asks for less). */
  rainEveryMs = 33;

  setInput(i: Partial<PlayerInput>) {
    this.input = { ...this.input, ...i };
  }

  resize(vp: Viewport) {
    this.vp = vp;
    this.canvas.width = Math.round(vp.width * vp.dpr);
    this.canvas.height = Math.round(vp.height * vp.dpr);
    const { width: sw, height: sh } = this.scene;
    const focus = vp.height > vp.width && this.scene.focusPortrait ? this.scene.focusPortrait : this.scene.focus;
    const visW = sw - this.pad * 2;
    const visH = sh - this.pad * 2;
    // cover. Not snapped to an integer: rounding up crops away the subject, and at
    // ≥4× nearest-neighbour the uneven pixel widths are not visible.
    const scale = Math.max(vp.width / visW, vp.height / visH);
    // centre on the focus point, clamped so we never show past the padded edge
    const ox = clamp(vp.width / 2 - focus.x * scale, vp.width - (sw - this.pad) * scale, -this.pad * scale);
    const oy = clamp(vp.height / 2 - focus.y * scale, vp.height - (sh - this.pad) * scale, -this.pad * scale);
    this.placement = { scale, offsetX: ox, offsetY: oy };
    this.onPlacement?.(this.placement);
    this.draw();
  }

  /** Play the lightning strike frames once (called on bridge thunder events). */
  strike() {
    if (this.scene.thunder && this.thunderFrame < 0) this.thunderFrame = this.scene.thunder[0];
  }

  start() {
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = this.last ? Math.min(250, now - this.last) : 0;
      this.last = now;
      this.step(dt);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.last = 0;
  }

  private step(dt: number) {
    if (!this.ready) return;
    const s = this.scene;
    const k = 1 - Math.exp(-dt / 600);
    this.lightLevel += ((this.input.light ? 1 : 0) - this.lightLevel) * k;
    this.rainLevel += (clamp01(this.input.rain) - this.rainLevel) * (1 - Math.exp(-dt / 1500));
    const target = skyLight(this.input.sunAlt);
    if (!this.light) this.light = target;
    else {
      const kl = 1 - Math.exp(-dt / 2200);
      for (const key of ["day", "golden", "blue", "deep"] as const) this.light[key] += (target[key] - this.light[key]) * kl;
    }
    this.parallax.x += (this.input.px - this.parallax.x) * (1 - Math.exp(-dt / 250));
    this.parallax.y += (this.input.py - this.parallax.y) * (1 - Math.exp(-dt / 250));

    this.acc += dt;
    let advanced = false;
    while (this.acc >= s.frameMs) {
      this.acc -= s.frameMs;
      advanced = true;
      this.frame = this.frame >= s.loop[1] ? s.loop[0] : this.frame + 1;
      if (this.thunderFrame >= 0 && s.thunder) {
        this.thunderFrame = this.thunderFrame >= s.thunder[1] ? -1 : this.thunderFrame + 1;
      }
    }
    // redraw on new frames, while easing values move, and ~30 fps while drawn rain falls
    // (static scenes only step once a second, which made their rain stutter)
    this.sinceDraw += dt;
    const raining = !this.hasRainLayers && !s.sheltered && this.rainLevel > 0.02;
    const easing =
      Math.abs(this.input.px - this.parallax.x) > 0.01 ||
      Math.abs((this.input.light ? 1 : 0) - this.lightLevel) > 0.01 ||
      (this.light !== null && Math.abs(skyLight(this.input.sunAlt).day - this.light.day) + Math.abs(skyLight(this.input.sunAlt).golden - this.light.golden) > 0.004);
    if (advanced || easing || dt === 0 || (raining && this.sinceDraw >= this.rainEveryMs)) {
      this.sinceDraw = 0;
      this.draw();
    }
  }

  private draw() {
    if (!this.ready) return;
    const s = this.scene;
    const n = this.nctx;
    n.globalCompositeOperation = "source-over";
    n.globalAlpha = 1;
    n.clearRect(0, 0, s.width, s.height);
    const thunder = this.thunderFrame >= 0;

    for (const l of s.layers) {
      let alpha = 1;
      if (l.kind === "thunder" && !thunder) continue;
      if (l.rain) {
        alpha = clamp01(this.rainLevel * 3 - (l.rain - 1));
        if (alpha <= 0.01) continue;
      }
      if (l.light) {
        alpha *= this.lightLevel;
        if (alpha <= 0.01) continue;
      }
      const f = l.kind === "static" ? 0 : l.kind === "thunder" ? this.thunderFrame : thunder && l.id === "bg" ? this.thunderFrame : this.frame;
      const img = this.images.get(l.id);
      if (!img) continue;
      // integer-pixel parallax
      const d = l.depth ?? 0;
      const dx = Math.round(-this.parallax.x * d * 2);
      const dy = Math.round(-this.parallax.y * d);
      n.globalCompositeOperation = l.blend ?? "source-over";
      n.globalAlpha = alpha;
      // frames run left to right, wrapping after `columns` (one row when unset)
      const cols = s.columns ?? s.frameCount;
      n.drawImage(img, (f % cols) * s.width, Math.floor(f / cols) * s.height, s.width, s.height, dx, dy, s.width, s.height);
    }
    n.globalCompositeOperation = "source-over";
    n.globalAlpha = 1;

    // warm light pools with a slow candle flicker
    if (s.glows && this.lightLevel > 0.01) {
      const t = performance.now() / 1000;
      const flicker = 0.88 + 0.07 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 12.9 + 1.7);
      n.globalCompositeOperation = "screen";
      for (const g of s.glows) {
        const a = g.strength * this.lightLevel * flicker;
        const grad = n.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
        grad.addColorStop(0, `rgba(${g.color},${a})`);
        grad.addColorStop(0.45, `rgba(${g.color},${a * 0.4})`);
        grad.addColorStop(1, `rgba(${g.color},0)`);
        n.fillStyle = grad;
        n.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
      }
      n.globalCompositeOperation = "source-over";
    }

    // art without its own rain layers gets drawn pixel rain
    if (!this.hasRainLayers && !this.scene.sheltered && this.rainLevel > 0.02) this.drawRain(n);

    // the sky's light over the art, from the sun's altitude: blue hour, golden hour, day, deep night.
    // Each scene keeps the time of day it was drawn in and gets only what differs.
    const L = this.light ?? skyLight(this.input.sunAlt);
    const wash = (mode: GlobalCompositeOperation, color: string, alpha: number) => {
      if (alpha < 0.01) return;
      n.globalCompositeOperation = mode;
      n.globalAlpha = Math.min(1, alpha);
      n.fillStyle = color;
      n.fillRect(0, 0, s.width, s.height);
    };
    const night = 1 - L.day;
    if (s.depicts === "day") {
      wash("multiply", "#2c3568", night * 0.55 + L.deep * 0.15);
      wash("multiply", "#5566b8", L.blue * 0.35);
      wash("soft-light", "#ff9a4d", L.golden * 0.5);
      wash("multiply", "#ffd2a6", L.golden * 0.18);
    } else if (s.depicts === "night") {
      wash("soft-light", "#a9c2e6", L.day * 0.5);
      wash("soft-light", "#ffb070", L.golden * 0.3);
    } else if (s.depicts === "dusk") {
      wash("soft-light", "#c4d4ea", L.day * (1 - L.golden) * 0.3);
      wash("multiply", "#2c3568", night * 0.4 + L.deep * 0.1);
    } else {
      wash("soft-light", "#ff9a4d", L.golden * 0.25);
      wash("multiply", "#2c3568", night * 0.3);
    }
    n.globalCompositeOperation = "source-over";
    n.globalAlpha = 1;

    const c = this.ctx;
    const { scale, offsetX, offsetY } = this.placement;
    const dpr = this.vp.dpr;
    c.imageSmoothingEnabled = false;
    c.fillStyle = "#000";
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.drawImage(this.native, Math.round(offsetX * dpr), Math.round(offsetY * dpr), Math.round(s.width * scale * dpr), Math.round(s.height * scale * dpr));
  }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
