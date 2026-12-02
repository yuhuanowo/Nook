/**
 * Rain-window scene. Original GLSL written for Nook (no third-party shader code).
 *
 * Pass 1 (OUTSIDE_FRAG): everything beyond the glass — physically-inspired sky
 *   keyed by real sun altitude, moon with phase, stars, fbm clouds, a seeded
 *   procedural skyline (3 parallax layers) whose windows light up at night,
 *   presence windows for friends, falling rain / snow, lightning.
 *   Rendered into a mipmapped texture.
 * Pass 2 (GLASS_FRAG): the window itself — condensation blur, drops that refract
 *   the outside texture, running drops that wipe trails, the frame, warm lamp
 *   reflection, optional pixel-art post, grade + grain.
 */

export const FULLSCREEN_VERT = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const COMMON = /* glsl */ `
float hash11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p, int oct) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { if (i >= oct) break; v += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; }
  return v;
}
`;

export const OUTSIDE_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform vec2 uRes;
uniform float uTime;      // seconds, animation clock
uniform float uSunAlt;    // degrees
uniform float uSunX;      // sun screen x (can be off-screen)
uniform float uMoonAlt;   // degrees
uniform float uMoonX;
uniform float uMoonPhase; // 0 new .5 full
uniform float uCloud, uFog, uRain, uSnow, uWind, uFlash;
uniform vec2 uPointer;    // -0.5..0.5
uniform float uSeed;
uniform int uOctaves;
uniform vec4 uPresence[16]; // (column, floor, state[0 focus,1 break,2 idle], tier 0..1)
uniform int uPresenceCount;

${COMMON}

const float HORIZON = 0.30;

// sky palette keyed on sun altitude (deg)
vec3 skyZenith(float a) {
  vec3 night = vec3(0.012, 0.018, 0.050);
  vec3 blue  = vec3(0.050, 0.075, 0.190);
  vec3 dusk  = vec3(0.150, 0.190, 0.420);
  vec3 gold  = vec3(0.230, 0.410, 0.720);
  vec3 day   = vec3(0.170, 0.420, 0.820);
  vec3 c = mix(night, blue, smoothstep(-18.0, -8.0, a));
  c = mix(c, dusk, smoothstep(-8.0, -1.0, a));
  c = mix(c, gold, smoothstep(-1.0, 7.0, a));
  return mix(c, day, smoothstep(7.0, 30.0, a));
}
vec3 skyHorizon(float a) {
  vec3 night = vec3(0.060, 0.065, 0.140);
  vec3 blue  = vec3(0.230, 0.230, 0.420);
  vec3 dusk  = vec3(0.960, 0.520, 0.360);
  vec3 gold  = vec3(0.990, 0.760, 0.520);
  vec3 day   = vec3(0.700, 0.840, 0.960);
  vec3 c = mix(night, blue, smoothstep(-16.0, -6.0, a));
  c = mix(c, dusk, smoothstep(-6.0, 0.5, a));
  c = mix(c, gold, smoothstep(0.5, 8.0, a));
  return mix(c, day, smoothstep(8.0, 28.0, a));
}

float daylightF() { return smoothstep(-8.0, 6.0, uSunAlt); }

vec3 sky(vec2 uv, vec2 p, float aspect) {
  float a = uSunAlt;
  float e = clamp((uv.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  vec3 col = mix(skyHorizon(a), skyZenith(a), pow(e, 0.55));

  // warm glow around the sun direction near the horizon (also after sunset)
  float dx = (uv.x - uSunX) * aspect;
  float glow = exp(-dx * dx * 1.6) * exp(-e * 3.5) * smoothstep(-14.0, 2.0, a) * (1.0 - smoothstep(18.0, 40.0, a));
  col += vec3(1.0, 0.55, 0.30) * glow * 0.55;

  // overcast: flatten toward grey that follows daylight
  float over = clamp(uCloud * 0.75 + uRain * 0.5, 0.0, 1.0);
  vec3 grey = mix(vec3(0.05, 0.055, 0.075), vec3(0.58, 0.62, 0.68), daylightF());
  col = mix(col, grey * (0.9 + 0.2 * (1.0 - e)), over * 0.85);

  // city light pollution at night
  float night = 1.0 - daylightF();
  col += vec3(0.55, 0.30, 0.16) * exp(-e * 5.0) * night * (0.18 + 0.35 * over);

  // stars
  float starVis = night * (1.0 - over) * smoothstep(0.05, 0.35, e);
  if (starVis > 0.001) {
    vec2 g = uv * vec2(aspect, 1.0) * 140.0;
    vec2 id = floor(g);
    vec2 r = hash22(id + uSeed);
    float s = step(0.985, r.x);
    vec2 c = fract(g) - 0.5 - (r - 0.5) * 0.6;
    float tw = 0.6 + 0.4 * sin(uTime * (1.0 + r.y * 3.0) + r.x * 40.0);
    col += vec3(0.85, 0.9, 1.0) * s * smoothstep(0.12, 0.0, length(c)) * tw * starVis * (0.5 + r.y);
  }

  // sun disc
  if (a > -2.0) {
    vec2 sp = vec2((uv.x - uSunX) * aspect, uv.y - (HORIZON + clamp(a, -2.0, 60.0) / 60.0 * 0.75));
    float d = length(sp);
    vec3 sunC = mix(vec3(1.0, 0.55, 0.30), vec3(1.0, 0.97, 0.88), smoothstep(0.0, 15.0, a));
    float vis = (1.0 - over * 0.9);
    col += sunC * smoothstep(0.035, 0.03, d) * vis * 1.4;
    col += sunC * exp(-d * 9.0) * 0.35 * vis;
  }

  // moon with phase
  if (uMoonAlt > -2.0) {
    vec2 mp = vec2((uv.x - uMoonX) * aspect, uv.y - (HORIZON + clamp(uMoonAlt, -2.0, 60.0) / 60.0 * 0.72));
    float r = 0.028;
    float disc = smoothstep(r, r - 0.002, length(mp));
    // phase: shadow circle offset along x
    float k = cos(uMoonPhase * 6.2831853); // 1 new, -1 full
    float sx = (uMoonPhase < 0.5 ? -1.0 : 1.0) * (1.0 - abs(k)) * r * 2.0 * (k > 0.0 ? 1.0 : -1.0);
    float shadow = smoothstep(r, r - 0.002, length(mp - vec2(sign(0.5 - uMoonPhase) * (1.0 + k) * r, 0.0)));
    float lit = disc * (1.0 - shadow * step(0.0, k + 1.0) * (k > -0.98 ? 1.0 : 0.0));
    float moonVis = (1.0 - daylightF() * 0.75) * (1.0 - over * 0.85);
    vec3 moonC = vec3(0.95, 0.93, 0.85);
    col = mix(col, moonC, lit * moonVis);
    col += moonC * exp(-length(mp) * 14.0) * 0.18 * moonVis;
    sx += 0.0;
  }

  // clouds (two drifting layers)
  float cov = clamp(uCloud * 0.85 + uRain * 0.3, 0.0, 1.0);
  if (cov > 0.02) {
    vec2 cp = vec2(p.x * 1.4, (uv.y - HORIZON) * 3.2) + vec2(uTime * (0.006 + uWind * 0.02), 0.0);
    float n = fbm(cp + uSeed, uOctaves);
    float n2 = fbm(cp * 2.2 + 31.0 - uTime * 0.004, uOctaves);
    float dens = smoothstep(1.0 - cov, 1.0 - cov + 0.35, n * 0.75 + n2 * 0.35) * smoothstep(0.0, 0.12, e);
    vec3 lightC = mix(vec3(0.10, 0.11, 0.16), vec3(0.96, 0.96, 0.98), daylightF());
    float sunset = smoothstep(-6.0, 1.0, a) * (1.0 - smoothstep(4.0, 14.0, a));
    lightC = mix(lightC, vec3(1.0, 0.62, 0.48), sunset * 0.7);
    vec3 shadeC = lightC * mix(0.55, 0.78, daylightF());
    shadeC += vec3(0.35, 0.18, 0.10) * (1.0 - daylightF()) * exp(-e * 2.5) * 0.6; // lit from below by the city
    vec3 cc = mix(shadeC, lightC, smoothstep(0.3, 0.9, n2));
    cc = mix(cc, grey, uRain * 0.6);
    col = mix(col, cc, dens * 0.92);
  }

  col += vec3(0.75, 0.8, 1.0) * uFlash * (0.6 + 0.4 * e);
  return col;
}

// ---- skyline ----
struct Hit { float inside; vec3 col; };

vec3 windowLight(float h, float warm) {
  return mix(vec3(1.0, 0.78, 0.46), vec3(0.78, 0.88, 1.0), step(warm, 0.18));
}

// one building layer. returns colour and coverage
vec4 layer(vec2 uv, float aspect, float idx, float density, float base, float range, vec3 tint, float detail) {
  float x = uv.x * aspect * density + idx * 13.7 + uPointer.x * (0.15 + idx * 0.35) * density;
  float col = floor(x);
  float fx = fract(x);
  float hr = hash11(col * 1.37 + idx * 91.0 + uSeed);
  // occasional towers
  float tall = step(0.86, hash11(col * 7.1 + idx));
  float h = base + range * (0.25 + 0.75 * hr * hr) + tall * range * 0.55;
  float gap = 0.04 + 0.06 * hash11(col + 3.0);
  if (fx < gap || fx > 1.0 - gap * 0.5) return vec4(0.0);
  float y = uv.y + uPointer.y * 0.01 * (idx + 1.0);
  if (y > h) {
    // rooftop details: water tank / shed / antenna (Taiwan rooftops)
    float rx = (fx - 0.5);
    float kind = hash11(col * 3.3 + idx * 5.0);
    if (detail > 0.5 && kind < 0.35 && y < h + 0.022 && abs(rx - 0.15) < 0.12) return vec4(tint * 0.92, 1.0);
    if (detail > 0.5 && kind > 0.8 && abs(rx + 0.1) < 0.012 && y < h + 0.06) {
      float blink = step(0.5, fract(uTime * 0.5 + hash11(col)));
      if (y > h + 0.055) return vec4(vec3(1.0, 0.15, 0.1) * blink * (1.0 - daylightF()) + tint, 1.0);
      return vec4(tint, 1.0);
    }
    return vec4(0.0);
  }
  vec3 c = tint;
  // windows
  float floors = 1.0 / (0.020 - idx * 0.004);
  float fy = y * floors;
  float fl = floor(fy);
  float wx = fx * (4.0 + floor(hr * 4.0));
  float wc = floor(wx);
  vec2 wf = vec2(fract(wx), fract(fy));
  float inWin = step(0.22, wf.x) * step(wf.x, 0.78) * step(0.28, wf.y) * step(wf.y, 0.78);
  float night = 1.0 - daylightF();
  float cellH = hash21(vec2(col * 17.0 + wc, fl + idx * 50.0) + uSeed);
  // lights toggle slowly over the evening
  float slow = hash21(vec2(col + wc * 3.0, fl) + floor(uTime / (90.0 + 60.0 * cellH)));
  float on = step(1.0 - (0.18 + 0.32 * night), mix(cellH, slow, 0.25));
  vec3 lit = windowLight(cellH, fract(cellH * 7.0)) * (0.55 + 0.45 * fract(cellH * 13.0));
  // gradient inside a lit window (darker bottom, furniture blob)
  lit *= 0.75 + 0.35 * wf.y;
  vec3 dayWin = mix(tint * 1.25, vec3(0.55, 0.65, 0.75), 0.25 * daylightF());

  // presence: friends get a warm window on the nearest layer
  float pres = 0.0; vec3 presC = vec3(0.0);
  if (idx > 1.5) {
    for (int i = 0; i < 16; i++) {
      if (i >= uPresenceCount) break;
      vec4 pr = uPresence[i];
      if (abs(pr.x - col) < 0.5 && abs(pr.y - fl) < 0.5 && wc < 1.5) {
        pres = 1.0;
        presC = pr.z < 0.5 ? vec3(1.0, 0.72, 0.38) : (pr.z < 1.5 ? vec3(0.55, 0.62, 0.8) : vec3(0.3, 0.32, 0.4));
        presC *= 0.7 + 0.8 * pr.w;
        presC *= 0.9 + 0.1 * sin(uTime * 1.3 + pr.x);
      }
    }
  }
  vec3 w = mix(dayWin, lit, on * night) ;
  w = mix(w, presC, pres);
  c = mix(c, w, inWin * (pres > 0.5 ? 1.0 : (0.35 + 0.65 * max(on * night, daylightF() * 0.4))));
  // soft facade shading
  c *= 0.85 + 0.15 * smoothstep(0.0, 0.5, fx);
  return vec4(c, 1.0);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);
  vec3 col = sky(uv, p, aspect);

  float dl = daylightF();
  vec3 hazeC = mix(vec3(0.09, 0.09, 0.15), vec3(0.62, 0.68, 0.76), dl);
  hazeC = mix(hazeC, skyHorizon(uSunAlt), 0.35 * (1.0 - uRain));
  float fog = clamp(uFog * 0.8 + uRain * 0.25, 0.0, 0.95);

  // far → near
  vec3 tFar  = mix(vec3(0.075, 0.08, 0.13), vec3(0.47, 0.53, 0.63), dl);
  vec3 tMid  = mix(vec3(0.050, 0.052, 0.085), vec3(0.34, 0.38, 0.47), dl);
  vec3 tNear = mix(vec3(0.028, 0.028, 0.045), vec3(0.22, 0.24, 0.30), dl);
  vec4 L0 = layer(uv, aspect, 0.0, 9.0, HORIZON - 0.02, 0.16, tFar, 0.0);
  vec4 L1 = layer(uv, aspect, 1.0, 5.5, HORIZON - 0.10, 0.22, tMid, 1.0);
  vec4 L2 = layer(uv, aspect, 2.0, 3.2, HORIZON - 0.22, 0.30, tNear, 1.0);
  col = mix(col, mix(L0.rgb, hazeC, 0.55 + fog * 0.35), L0.a);
  col = mix(col, mix(L1.rgb, hazeC, 0.25 + fog * 0.4), L1.a);
  col = mix(col, mix(L2.rgb, hazeC, fog * 0.3), L2.a);

  // ground / street glow
  float ground = smoothstep(0.09, 0.0, uv.y);
  col = mix(col, mix(vec3(0.02, 0.02, 0.03), vec3(0.18, 0.2, 0.22), dl) + vec3(0.25, 0.15, 0.08) * (1.0 - dl) * 0.5, ground);
  // wet street reflections when raining
  col += vec3(1.0, 0.7, 0.4) * (1.0 - dl) * uRain * smoothstep(0.09, 0.0, uv.y) * vnoise(vec2(uv.x * 60.0, uTime * 0.6)) * 0.25;

  // falling rain beyond the glass
  if (uRain > 0.01) {
    float slant = 0.08 + uWind * 0.25;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float sc = 60.0 + fi * 45.0;
      vec2 rp = vec2(uv.x * aspect + uv.y * slant, uv.y);
      rp *= vec2(sc, sc * 0.08);
      rp.y += uTime * (5.0 + fi * 2.5);
      vec2 id = floor(rp);
      float h = hash21(id + fi * 31.0);
      float streak = step(1.0 - uRain * 0.55, h) * smoothstep(0.08, 0.0, abs(fract(rp.x) - 0.5) - 0.02) * smoothstep(0.0, 0.3, fract(rp.y)) * smoothstep(1.0, 0.6, fract(rp.y));
      col += mix(vec3(0.25, 0.28, 0.35), vec3(0.75, 0.8, 0.9), dl) * streak * (0.10 + 0.06 * fi) * uRain;
    }
  }
  // snow
  if (uSnow > 0.01) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float sc = 18.0 + fi * 14.0;
      vec2 sp = uv * vec2(aspect, 1.0) * sc;
      sp.y += uTime * (0.6 + fi * 0.35);
      sp.x += sin(uTime * 0.7 + sp.y * 0.6 + fi) * 0.4 + uTime * uWind * 0.5;
      vec2 id = floor(sp);
      vec2 r = hash22(id + fi * 7.0);
      float s = step(1.0 - uSnow * 0.6, r.x) * smoothstep(0.16 - fi * 0.03, 0.0, length(fract(sp) - 0.5 - (r - 0.5) * 0.5));
      col += vec3(0.9, 0.92, 1.0) * s * (0.5 + 0.3 * fi) * mix(0.45, 1.0, dl);
    }
  }

  col += vec3(0.6, 0.65, 0.8) * uFlash * 0.25;
  outColor = vec4(col, 1.0);
}`;

export const GLASS_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uOutside;
uniform vec2 uRes;
uniform float uTime;
uniform float uRain;     // 0..1 drops on glass
uniform float uFog;      // condensation
uniform float uDaylight; // 0..1
uniform float uLamp;     // 0/1 (smoothed)
uniform float uFlash;
uniform float uPixel;    // 0..1 pixel-art style
uniform float uDrops;    // quality multiplier for drop layers
uniform vec2 uPointer;

${COMMON}

// static droplets on a jittered grid; returns (normal.xy, mask)
vec3 staticDrops(vec2 uv, float scale, float t, float amount) {
  vec2 g = uv * scale;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 r = hash22(id);
  vec2 c = (r - 0.5) * 0.7;
  float life = fract(t * (0.05 + r.y * 0.08) + r.x);
  float present = step(1.0 - amount, hash21(id + 7.7)) * smoothstep(0.0, 0.05, life) * smoothstep(1.0, 0.85, life);
  float rad = 0.12 + 0.22 * r.y;
  vec2 d = f - c;
  float m = smoothstep(rad, rad * 0.65, length(d)) * present;
  return vec3(d / rad, m);
}

// running drops: a drop per column sliding down with stutter, wiping a trail
vec4 runningDrops(vec2 uv, float aspect, float t, float amount) {
  vec2 g = vec2(uv.x * aspect * 6.0, uv.y * 1.2);
  float colId = floor(g.x);
  float rc = hash11(colId * 3.1);
  if (rc > amount * 0.9 + 0.05) return vec4(0.0);
  float fx = fract(g.x) - 0.5;
  float wob = sin(uv.y * 40.0 + rc * 20.0) * 0.06 + sin(uv.y * 13.0) * 0.04;
  float speed = 0.06 + rc * 0.1;
  float yy = fract(-t * speed + rc);           // drop head 0..1 down the column
  float stutter = 0.5 + 0.5 * sin(t * 3.0 + rc * 9.0);
  float head = 1.2 - yy * 1.4 - stutter * 0.02;
  float dy = (g.y - head);
  vec2 d = vec2((fx - wob) * 1.0, dy * 2.5);
  float r = 0.13 + 0.06 * rc;
  float m = smoothstep(r, r * 0.6, length(d));
  // trail above the head
  float trail = smoothstep(0.08, 0.0, abs(fx - wob)) * smoothstep(head, head + 0.6, g.y) * step(head, g.y) * 0.9;
  trail *= smoothstep(head + 1.2, head + 0.2, g.y);
  // tiny droplets left in the trail
  vec2 tg = vec2((fx - wob) * 10.0, g.y * 30.0);
  vec2 tid = floor(tg);
  float tdrop = step(0.7, hash21(tid + colId)) * smoothstep(0.32, 0.1, length(fract(tg) - 0.5)) * trail;
  return vec4(d / r, max(m, tdrop * 0.6), trail);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;

  // pixel-art style: quantise uv
  if (uPixel > 0.5) {
    vec2 px = vec2(320.0, 320.0 / aspect);
    uv = (floor(uv * px) + 0.5) / px;
  }

  float rain = uRain;
  vec2 offset = vec2(0.0);
  float dropMask = 0.0;
  float clear = 0.0;

  if (rain > 0.01) {
    vec2 auv = vec2(uv.x * aspect, uv.y);
    vec3 s1 = staticDrops(auv, 22.0, uTime, rain * 0.85);
    vec3 s2 = staticDrops(auv + 3.1, 38.0, uTime * 1.3, rain * 0.75 * uDrops);
    vec4 rd = runningDrops(uv, aspect, uTime, rain);
    offset += s1.xy * s1.z * 0.010 + s2.xy * s2.z * 0.006 + rd.xy * rd.z * 0.014;
    dropMask = max(max(s1.z, s2.z * 0.8), rd.z);
    clear = rd.w;
  }

  // condensation blur: more when raining/foggy, wiped by running drop trails
  float fogBlur = clamp(uFog * 0.6 + rain * 0.75, 0.0, 1.0) * (1.0 - clear * 0.85);
  float lod = mix(0.0, 4.0, fogBlur) * (1.0 - dropMask);
  vec2 par = uPointer * vec2(0.012, 0.006);
  vec3 col = textureLod(uOutside, uv - offset * 2.2 + par, lod).rgb;
  // drops are sharper and slightly brighter (they act as lenses)
  vec3 sharp = textureLod(uOutside, uv - offset * 6.0 + par, 0.5).rgb;
  // drops gather light: lift their floor, add a soft specular highlight from the room / sky
  vec2 nrm = offset / max(length(offset), 1e-4);
  float spec = pow(max(0.0, dot(nrm, normalize(vec2(0.45, -0.75)))), 6.0);
  vec3 dropCol = sharp * 1.25 + mix(vec3(0.05, 0.05, 0.07), vec3(0.12, 0.13, 0.15), uDaylight);
  dropCol += (vec3(1.0, 0.85, 0.65) * uLamp * (1.0 - uDaylight) + vec3(0.9) * uDaylight) * spec * 0.35;
  col = mix(col, dropCol, dropMask * 0.85);
  // frosted veil
  vec3 veil = mix(vec3(0.05, 0.055, 0.075), vec3(0.75, 0.78, 0.82), uDaylight);
  col = mix(col, veil, fogBlur * 0.18 * (1.0 - dropMask));

  // ---- interior: window frame + sill + lamp ----
  float night = 1.0 - uDaylight;
  vec3 lampC = vec3(1.0, 0.70, 0.40);
  // lamp reflection on the glass (bottom-left), stronger at night
  float lr = length((uv - vec2(0.16, 0.18)) * vec2(aspect, 1.0));
  col += lampC * exp(-lr * 4.5) * 0.22 * uLamp * (0.35 + 0.65 * night) * (1.0 - dropMask * 0.5);

  // frame: border + mullions (a 2×2 window)
  vec2 q = uv;
  float fw = 0.018;
  float border = step(q.x, fw * 1.6 / aspect * 1.0 + 0.012) + step(1.0 - fw * 1.6 / aspect - 0.012, q.x) + step(1.0 - fw * 2.2, q.y);
  float mull = step(abs(q.x - 0.5), 0.009) + step(abs(q.y - 0.56), 0.012);
  float sill = step(q.y, 0.075);
  float frame = clamp(border + mull + sill, 0.0, 1.0);
  vec3 wood = mix(vec3(0.07, 0.055, 0.05), vec3(0.34, 0.27, 0.22), uDaylight);
  // lamp lights the frame warmly from the left
  wood += lampC * uLamp * night * 0.18 * smoothstep(0.9, 0.0, uv.x) * smoothstep(0.8, 0.0, uv.y);
  // bevel highlight
  float bevel = step(abs(q.x - 0.5), 0.004) * 0.06 + step(abs(q.y - 0.56), 0.004) * 0.05;
  wood += bevel;
  // sill top edge highlight
  wood += smoothstep(0.003, 0.0, abs(q.y - 0.075)) * (0.12 + 0.25 * uLamp * night);
  col = mix(col, wood, frame);

  // lightning lights the room
  col += vec3(0.5, 0.55, 0.7) * uFlash * 0.35;

  // grade: gentle filmic + vignette + grain
  col = col / (1.0 + col * 0.25);
  col = pow(col, vec3(0.95));
  float vig = smoothstep(1.25, 0.35, length((vUv - 0.5) * vec2(aspect * 0.9, 1.0)));
  col *= mix(0.72, 1.0, vig);
  col += (hash21(vUv * uRes + fract(uTime) * 100.0) - 0.5) * 0.018;

  if (uPixel > 0.5) col = floor(col * 14.0 + 0.5) / 14.0;
  outColor = vec4(col, 1.0);
}`;
