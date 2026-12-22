/**
 * The 「流動」 backdrops: the first generated gradients (v1), kept exactly as they looked —
 * colours folding into each other like heat haze or ink in water. One full-screen
 * triangle and one small fragment shader (WebGL 1). The shader is v1's "flow" mode,
 * unchanged (it already carries a 1/128 per-pixel noise that works as dither and grain).
 *
 * Around it, what every backdrop does:
 * - drawn at about half the screen's resolution (never more than ~900 px across) and
 *   stretched, at most ~30 frames a second — v1's look depends on that softness;
 * - if the GPU still can't keep up (two slow 2-second windows after a warm-up), fewer
 *   pixels again (70 %, then 50 % of that), redrawn at once so nothing flashes;
 * - stops when the tab is hidden; motion off or reduced motion draws one still frame;
 * - reports how bright the drawn picture is (a few pixels read back right after drawing).
 */
const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `precision mediump float;
uniform vec2 r;uniform float t;uniform vec3 c0;uniform vec3 c1;uniform vec3 c2;uniform vec3 c3;
uniform float rain;uniform float dim;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),u.x),u.y);}
// octaves turned against each other so the noise grid never lines up into squares
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<4;i++){v+=a*n(p);p=m*p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
vec3 pal(float x){x=clamp(x,0.,1.);
 if(x<.3333)return mix(c0,c1,x*3.);if(x<.6667)return mix(c1,c2,(x-.3333)*3.);return mix(c2,c3,(x-.6667)*3.);}
void main(){
 vec2 uv=gl_FragCoord.xy/r;float asp=r.x/r.y;vec2 p=vec2(uv.x*asp,uv.y);
 vec2 q=vec2(fbm(p*1.3+vec2(0.,t*.05)),fbm(p*1.3+vec2(5.2,1.3)-t*.04));
 float v=fbm(p*1.1+q*1.9+vec2(t*.015,0.));
 v=smoothstep(.18,.86,v*.9+uv.y*.22);
 // the brightest colour only in the crests: the clock sits on the middle tones
 vec3 col=pal(v*.88);
 // rain outside: a cooler, darker, softly veiled version of the same colours
 float l=dot(col,vec3(.299,.587,.114));
 col=mix(col,vec3(l)*vec3(.92,.97,1.05)*.8,rain*.35);
 col*=dim;
 col+=(h(gl_FragCoord.xy+fract(t))-.5)/128.;
 gl_FragColor=vec4(col,1.);
}`;

interface FlowInput {
  /** four colours, deep → bright, 0..1 sRGB */
  colors: [number, number, number][];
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

/** pixel budget as a fraction of v1's own resolution */
const FALLBACK = [1, 0.7, 0.5];

export class FlowRenderer {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private last = 0;
  private time = Math.random() * 400;
  private input: FlowInput | null = null;
  private cssW = 0;
  private cssH = 0;
  private level = 0;
  private frames: number[] = [];
  private warmUntil = 0;
  private slowWindows = 0;
  private measureAt = 0;
  onBrightness: ((b: Brightness) => void) | null = null;

  /** null when WebGL isn't available (the caller shows the CSS picture instead) */
  static create(canvas: HTMLCanvasElement): FlowRenderer | null {
    const gl = canvas.getContext("webgl", { antialias: false, depth: false, stencil: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false });
    if (!gl) return null;
    try {
      return new FlowRenderer(canvas, gl);
    } catch (e) {
      console.warn("[nook flow] WebGL setup failed, showing the still picture", e);
      return null;
    }
  }

  private constructor(
    private canvas: HTMLCanvasElement,
    gl: WebGLRenderingContext,
  ) {
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
    gl.useProgram(prog);
    this.prog = prog;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const u of ["r", "t", "c0", "c1", "c2", "c3", "rain", "dim"]) this.loc[u] = gl.getUniformLocation(prog, u);
  }

  /** CSS size of the screen; the drawing buffer is a fraction of it (capped) */
  resize(width: number, height: number) {
    this.cssW = width;
    this.cssH = height;
    this.applySize();
    this.draw();
  }

  private applySize() {
    // v1: about half the CSS pixels, never more than ~900 across; less again on a slow GPU
    const scale = Math.min(0.5, 900 / Math.max(1, this.cssW)) * FALLBACK[this.level];
    this.canvas.width = Math.max(2, Math.round(this.cssW * scale));
    this.canvas.height = Math.max(2, Math.round(this.cssH * scale));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  set(input: FlowInput) {
    const wasMoving = this.input?.moving;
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
    this.warmUntil = this.last + 2500;
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = now - this.last;
      if (dt < 33) return; // ~30 fps is plenty for something this slow
      this.last = now;
      this.time += Math.min(dt, 100) / 1000;
      this.draw();
      this.track(now);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** two slow 2-second windows in a row (under 24 of the ~30 asked for): fewer pixels */
  private track(now: number) {
    if (now < this.warmUntil) return;
    this.frames.push(now);
    if (now - this.frames[0] < 2000) return;
    const fps = ((this.frames.length - 1) * 1000) / (now - this.frames[0]);
    this.canvas.dataset.fps = String(Math.round(fps));
    this.frames = [];
    this.slowWindows = fps < 24 ? this.slowWindows + 1 : 0;
    if (this.slowWindows >= 2 && this.level < FALLBACK.length - 1) {
      this.level++;
      this.slowWindows = 0;
      this.applySize();
      this.draw();
    }
  }

  /** Start no higher than this fallback step (畫面品質: 0 high, 1 medium, 2 low); it may still step lower. */
  setFloor(step: number) {
    const next = Math.max(this.level, Math.min(FALLBACK.length - 1, step));
    if (next === this.level) return;
    this.level = next;
    this.applySize();
    this.draw();
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  draw() {
    const i = this.input;
    if (!i || !this.cssW) return;
    const gl = this.gl;
    const L = this.loc;
    gl.useProgram(this.prog);
    gl.uniform2f(L.r, this.canvas.width, this.canvas.height);
    gl.uniform1f(L.t, this.time * i.speed);
    i.colors.forEach((c, k) => gl.uniform3f(L[`c${k}`], c[0], c[1], c[2]));
    gl.uniform1f(L.rain, i.rain);
    gl.uniform1f(L.dim, i.dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const now = performance.now();
    if (this.onBrightness && now > this.measureAt) {
      this.measureAt = now + 4000;
      this.onBrightness(this.measure());
    }
  }

  /** a 9×6 grid of pixels, read right after drawing (before the buffer is cleared) */
  private measure(): Brightness {
    const gl = this.gl;
    const px = new Uint8Array(4);
    let all = 0;
    let centre = 0;
    let m = 0;
    for (let gy = 0; gy < 6; gy++)
      for (let gx = 0; gx < 9; gx++) {
        gl.readPixels(Math.floor(((gx + 0.5) / 9) * this.canvas.width), Math.floor(((gy + 0.5) / 6) * this.canvas.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const l = (0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255;
        all += l;
        if (gx >= 2 && gx <= 6 && gy >= 2 && gy <= 3) {
          centre += l;
          m++;
        }
      }
    return { all: all / 54, centre: centre / m };
  }

  /** stop drawing; the context goes with the canvas (forcing loseContext would break a remount on the same canvas) */
  dispose() {
    this.stop();
    this.input = null;
    this.onBrightness = null;
  }
}

/** "#rrggbb" → 0..1 sRGB floats for the shader (it blends in sRGB, which reads softer) */
export function hexToVec(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
