import type { GradientMotion } from "./presets";

/**
 * One full-screen triangle and one small fragment shader (WebGL 1, so it runs nearly
 * everywhere). Cheap by design:
 * - drawn at a fraction of the screen's resolution and stretched (gradients have no
 *   detail to lose), at most ~30 frames a second;
 * - stops when the tab is hidden; with motion off (or reduced motion) it draws one
 *   frame and only redraws when something changes.
 */
const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const FRAG = `precision mediump float;
uniform vec2 r;uniform float t;uniform vec3 c0;uniform vec3 c1;uniform vec3 c2;uniform vec3 c3;
uniform float mode;uniform float rain;uniform float dim;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),u.x),u.y);}
// octaves turned against each other so the noise grid never lines up into squares
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<4;i++){v+=a*n(p);p=m*p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
vec3 pal(float x){x=clamp(x,0.,1.);
 if(x<.3333)return mix(c0,c1,x*3.);if(x<.6667)return mix(c1,c2,(x-.3333)*3.);return mix(c2,c3,(x-.6667)*3.);}
void main(){
 vec2 uv=gl_FragCoord.xy/r;float asp=r.x/r.y;vec2 p=vec2(uv.x*asp,uv.y);
 vec3 col;
 if(mode<.5){
  vec2 q=vec2(fbm(p*1.3+vec2(0.,t*.05)),fbm(p*1.3+vec2(5.2,1.3)-t*.04));
  float v=fbm(p*1.1+q*1.9+vec2(t*.015,0.));
  v=smoothstep(.18,.86,v*.9+uv.y*.22);
  // the brightest colour only in the crests: the clock sits on the middle tones
  col=pal(v*.88);
 }else if(mode<1.5){
  float s=0.;
  for(int i=0;i<7;i++){float fi=float(i);
   float hx=h(vec2(fi,3.1)),hy=h(vec2(7.7,fi)),hs=h(vec2(fi,fi*1.3+2.));
   float x=(.1+.8*hx)*asp+.08*sin(t*(.13+.1*hs)+fi*1.7);
   float y=fract(t*(.01+.012*hs)+hy)*1.6-.3;
   float rad=.07+.07*hs;vec2 d=(p-vec2(x,y))*vec2(1.,.82);s+=rad*rad/max(dot(d,d),1e-4);}
  float blob=smoothstep(.9,1.15,s);
  vec3 bg=mix(c0,c1,smoothstep(0.,1.,uv.y*.9+.05*sin(t*.1)));
  vec3 lava=mix(c2,c3,clamp((s-1.)*.45,0.,1.));
  col=mix(bg,lava,blob);
  col+=c2*.18*smoothstep(.3,.75,s)*(1.-blob);
 }else if(mode<2.5){
  float base=uv.y;
  vec3 sky=mix(c0,c1,smoothstep(.0,1.,1.-base*.9));
  float w=fbm(vec2(p.x*1.4+t*.03,t*.02));
  float y=.62+.12*sin(p.x*1.6+t*.07)+.18*(w-.5);
  float band=exp(-pow((uv.y-y)*5.5,2.));
  float y2=.45+.1*sin(p.x*2.3-t*.05+1.)+.15*(fbm(vec2(p.x*2.1-t*.02,3.))-.5);
  float band2=exp(-pow((uv.y-y2)*8.,2.))*.6;
  float rays=.55+.45*fbm(vec2(p.x*9.,t*.08));
  col=sky+pal(.55+.45*w)*band*rays*.9+c2*band2*rays*.7;
 }else{
  float v=uv.y*.75+.25*fbm(p*.8+vec2(t*.01,0.));
  col=pal(v);
 }
 // rain outside: a cooler, darker, softly veiled version of the same colours
 float l=dot(col,vec3(.299,.587,.114));
 col=mix(col,vec3(l)*vec3(.92,.97,1.05)*.8,rain*.35);
 col*=dim;
 col+=(h(gl_FragCoord.xy+fract(t))-.5)/128.;
 gl_FragColor=vec4(col,1.);
}`;

const MODES: Record<GradientMotion, number> = { flow: 0, lava: 1, bands: 2, still: 3 };

export interface GradientInput {
  colors: [number, number, number][];
  motion: GradientMotion;
  speed: number;
  /** 0..1 rain outside */
  rain: number;
  /** overall multiplier (night) */
  dim: number;
  /** animate (false: one still frame) */
  moving: boolean;
}

export class GradientRenderer {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private last = 0;
  private time = Math.random() * 400;
  private input: GradientInput | null = null;
  private scale = 0.5;

  /** null when WebGL isn't available (the caller shows the CSS picture instead) */
  static create(canvas: HTMLCanvasElement): GradientRenderer | null {
    const gl = canvas.getContext("webgl", { antialias: false, depth: false, stencil: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false });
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
    for (const u of ["r", "t", "c0", "c1", "c2", "c3", "mode", "rain", "dim"]) this.loc[u] = gl.getUniformLocation(prog, u);
  }

  /** CSS size of the screen; the drawing buffer is a fraction of it (capped) */
  resize(width: number, height: number) {
    // about half the CSS pixels, never more than ~900 across: a soft gradient doesn't need more
    this.scale = Math.min(0.5, 900 / Math.max(1, width));
    this.canvas.width = Math.max(2, Math.round(width * this.scale));
    this.canvas.height = Math.max(2, Math.round(height * this.scale));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.draw();
  }

  set(input: GradientInput) {
    const wasMoving = this.input?.moving;
    this.input = input;
    if (input.moving && !wasMoving) this.start();
    if (!input.moving) {
      this.stop();
      this.draw();
    }
  }

  start() {
    if (this.raf || !this.input?.moving) return;
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = now - this.last;
      if (dt < 33) return; // ~30 fps is plenty for something this slow
      this.last = now;
      this.time += Math.min(dt, 100) / 1000;
      this.draw();
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  draw() {
    const i = this.input;
    if (!i) return;
    const gl = this.gl;
    const L = this.loc;
    gl.useProgram(this.prog);
    gl.uniform2f(L.r, this.canvas.width, this.canvas.height);
    gl.uniform1f(L.t, this.time * i.speed);
    i.colors.forEach((c, k) => gl.uniform3f(L[`c${k}`], c[0], c[1], c[2]));
    gl.uniform1f(L.mode, MODES[i.motion]);
    gl.uniform1f(L.rain, i.rain);
    gl.uniform1f(L.dim, i.dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** stop drawing; the context goes with the canvas (forcing loseContext would break a remount on the same canvas) */
  dispose() {
    this.stop();
    this.input = null;
  }
}

/** "#rrggbb" → linear-ish 0..1 floats for the shader (it blends in sRGB, which reads softer) */
export function hexToVec(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
