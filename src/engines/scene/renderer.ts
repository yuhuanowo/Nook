import { FULLSCREEN_VERT, GLASS_FRAG, OUTSIDE_FRAG } from "./shaders";

/** Flat numeric frame input (postMessage-friendly). Produced by ./frame.ts */
export interface FrameInput {
  sunAlt: number; // deg
  sunX: number;
  moonAlt: number; // deg
  moonX: number;
  moonPhase: number;
  daylight: number;
  cloud: number;
  fog: number;
  rain: number;
  snow: number;
  wind: number;
  lamp: number;
  pixel: number;
  pointerX: number; // -0.5..0.5
  pointerY: number;
  presence: number[]; // up to 16 × [col, floor, state, tier]
  quality: "low" | "medium" | "high";
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

const QUALITY = {
  low: { scale: 0.45, octaves: 3, drops: 0.0, dprCap: 1 },
  medium: { scale: 0.7, octaves: 4, drops: 0.6, dprCap: 1.5 },
  high: { scale: 1, octaves: 5, drops: 1.0, dprCap: 2 },
} as const;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`shader compile failed: ${log}`);
  }
  return s;
}

function program(gl: WebGL2RenderingContext, frag: string) {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, FULLSCREEN_VERT));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.bindAttribLocation(p, 0, "aPos");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link failed: ${gl.getProgramInfoLog(p)}`);
  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(p, name));
    return uniforms.get(name)!;
  };
  return { p, u };
}

export class SceneRenderer {
  private gl: WebGL2RenderingContext;
  private outside: ReturnType<typeof program>;
  private glass: ReturnType<typeof program>;
  private vao: WebGLVertexArrayObject;
  private fbo: WebGLFramebuffer;
  private tex: WebGLTexture;
  private fboSize = [0, 0];
  private w = 1;
  private h = 1;
  private dpr = 1;
  private seed = Math.random() * 100;
  quality: FrameInput["quality"] = "medium";

  constructor(private canvas: AnyCanvas) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    this.outside = program(gl, OUTSIDE_FRAG);
    this.glass = program(gl, GLASS_FRAG);

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.tex = gl.createTexture()!;
    this.fbo = gl.createFramebuffer()!;
  }

  resize(cssW: number, cssH: number, dpr: number) {
    const cap = QUALITY[this.quality].dprCap;
    this.dpr = Math.min(dpr, cap);
    this.w = Math.max(1, Math.round(cssW * this.dpr));
    this.h = Math.max(1, Math.round(cssH * this.dpr));
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ensureFbo();
  }

  setQuality(q: FrameInput["quality"], cssW: number, cssH: number, dpr: number) {
    if (q === this.quality) return;
    this.quality = q;
    this.resize(cssW, cssH, dpr);
  }

  private ensureFbo() {
    const gl = this.gl;
    const s = QUALITY[this.quality].scale;
    const fw = Math.max(64, Math.round(this.w * s));
    const fh = Math.max(64, Math.round(this.h * s));
    if (fw === this.fboSize[0] && fh === this.fboSize[1]) return;
    this.fboSize = [fw, fh];
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(t: number, f: FrameInput, flash: number) {
    const gl = this.gl;
    const q = QUALITY[this.quality];
    gl.bindVertexArray(this.vao);

    // ---- pass 1: outside → texture
    const [fw, fh] = this.fboSize;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, fw, fh);
    const o = this.outside;
    gl.useProgram(o.p);
    gl.uniform2f(o.u("uRes"), fw, fh);
    gl.uniform1f(o.u("uTime"), t);
    gl.uniform1f(o.u("uSunAlt"), f.sunAlt);
    gl.uniform1f(o.u("uSunX"), f.sunX);
    gl.uniform1f(o.u("uMoonAlt"), f.moonAlt);
    gl.uniform1f(o.u("uMoonX"), f.moonX);
    gl.uniform1f(o.u("uMoonPhase"), f.moonPhase);
    gl.uniform1f(o.u("uCloud"), f.cloud);
    gl.uniform1f(o.u("uFog"), f.fog);
    gl.uniform1f(o.u("uRain"), f.rain);
    gl.uniform1f(o.u("uSnow"), f.snow);
    gl.uniform1f(o.u("uWind"), f.wind);
    gl.uniform1f(o.u("uFlash"), flash);
    gl.uniform2f(o.u("uPointer"), f.pointerX, f.pointerY);
    gl.uniform1f(o.u("uSeed"), this.seed);
    gl.uniform1i(o.u("uOctaves"), q.octaves);
    const pres = new Float32Array(64);
    pres.set(f.presence.slice(0, 64));
    gl.uniform4fv(o.u("uPresence"), pres);
    gl.uniform1i(o.u("uPresenceCount"), Math.min(16, Math.floor(f.presence.length / 4)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.generateMipmap(gl.TEXTURE_2D);

    // ---- pass 2: glass → screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const g = this.glass;
    gl.useProgram(g.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(g.u("uOutside"), 0);
    gl.uniform2f(g.u("uRes"), this.w, this.h);
    gl.uniform1f(g.u("uTime"), t);
    gl.uniform1f(g.u("uRain"), f.rain);
    gl.uniform1f(g.u("uFog"), f.fog);
    gl.uniform1f(g.u("uDaylight"), f.daylight);
    gl.uniform1f(g.u("uLamp"), f.lamp);
    gl.uniform1f(g.u("uFlash"), flash);
    gl.uniform1f(g.u("uPixel"), f.pixel);
    gl.uniform1f(g.u("uDrops"), q.drops);
    gl.uniform2f(g.u("uPointer"), f.pointerX, f.pointerY);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    const gl = this.gl;
    gl.deleteTexture(this.tex);
    gl.deleteFramebuffer(this.fbo);
    gl.deleteProgram(this.outside.p);
    gl.deleteProgram(this.glass.p);
  }
}
