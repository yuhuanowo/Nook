"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { defaultLocation, effectiveTime, effectiveWeather, skyAt } from "@/engines/bridge/derive";
import { useBridge } from "@/engines/bridge/store";
import { getGradient, gradientBrightness, hexToOklab, type GradientPreset } from "@/engines/scene/gradient/presets";
import { GradientRenderer, renderThumb, type Brightness } from "@/engines/scene/gradient/renderer";
import { useRoomPrefs } from "@/features/room/store";

/** "#rrggbb" for any CSS colour (oklch, var()…), read back from a 1×1 canvas. */
function toHex(css: string): string | null {
  const c = document.createElement("canvas").getContext("2d");
  if (!c) return null;
  c.fillStyle = "#000";
  c.fillStyle = css;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** The 主色 preset: six steps of the room's accent scale, deep to bright. */
function accentPalette(accent: string): GradientPreset["palette"] | null {
  if (typeof document === "undefined") return null;
  const s = getComputedStyle(document.documentElement);
  const steps = [100, 200, 400, 700, 900, 1100].map((k) => s.getPropertyValue(`--scheme-${accent}-${k}`).trim());
  if (steps.some((x) => !x)) return null;
  const hex = steps.map(toHex);
  return hex.every(Boolean) ? (hex as GradientPreset["palette"]) : null;
}

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The palette a preset paints with right now (主色 follows the accent). */
function usePalette(preset: GradientPreset) {
  const accent = useRoomPrefs((s) => s.accent);
  const [fromAccent, setFromAccent] = useState<GradientPreset["palette"] | null>(null);
  const isAccent = preset.id === "accent";
  // read a frame later, once the theme for this accent has been applied
  useEffect(() => {
    if (!isAccent) return;
    const id = requestAnimationFrame(() => setFromAccent(accentPalette(accent)));
    return () => cancelAnimationFrame(id);
  }, [isAccent, accent]);
  return useMemo(() => (isAccent && fromAccent) || preset.palette, [isAccent, fromAccent, preset]);
}

/** The palette in OKLab; the 主色 scale is muted in dark mode, so its chroma is lifted a little. */
function oklabPalette(preset: GradientPreset, palette: GradientPreset["palette"]): [number, number, number][] {
  const ok = palette.map(hexToOklab);
  return preset.id === "accent" ? ok.map(([l, a, b], i) => [l, a * (1.35 + i * 0.05), b * (1.35 + i * 0.05)]) : ok;
}

/** A generated backdrop (gradient:<id>): painted live on the GPU, or its still CSS picture without WebGL. */
export function GradientStage({ sceneId }: { sceneId: string }) {
  const preset = getGradient(sceneId);
  const moving = useBridge((s) => s.sceneMotion);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gl, setGl] = useState<boolean | null>(null);
  const palette = usePalette(preset);

  // what the rest of the room reads from the backdrop: its light, how bright it is, how much shade
  // behind the clock — a first guess from the palette, then what the picture really measures
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--scene-light", preset.id === "accent" ? palette[4] : preset.light);
    const guess = gradientBrightness(palette);
    root.style.setProperty("--scene-bright", guess.toFixed(2));
    root.style.setProperty("--scene-scrim", String(Math.min(0.34, Math.max(0.1, (guess - 0.3) * 0.7))));
  }, [palette, preset]);

  // pale presets take dark type while it's light out (like the pale pixel scenes)
  useEffect(() => {
    const root = document.documentElement;
    const ink = preset.ink;
    const apply = () => {
      const s = useBridge.getState();
      const loc = s.location ?? defaultLocation();
      const day = skyAt(effectiveTime(s), loc.lat, loc.lon).sunAltitude > 0;
      if (ink && day) {
        root.dataset.ink = "dark";
        root.dataset.inkScene = sceneId;
        root.style.setProperty("--scene-ink", ink.color);
        root.style.setProperty("--scene-light", ink.accent);
      } else if (root.dataset.inkScene === sceneId) {
        delete root.dataset.ink;
        delete root.dataset.inkScene;
      }
    };
    apply();
    const id = window.setInterval(apply, 60_000);
    return () => {
      window.clearInterval(id);
      if (root.dataset.inkScene === sceneId) {
        delete root.dataset.ink;
        delete root.dataset.inkScene;
      }
    };
  }, [preset, sceneId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const r = GradientRenderer.create(canvas);
    let ok = !!r;
    try {
      r?.prepare(preset.shader);
    } catch (e) {
      console.warn("[nook gradient]", e);
      ok = false;
    }
    setGl(ok);
    if (!r || !ok) return;
    const root = document.documentElement;
    r.onBrightness = (b: Brightness) => {
      root.style.setProperty("--scene-bright", b.all.toFixed(2));
      // pale behind the clock → a deeper shade there (0.1 on dark pictures, up to 0.34)
      root.style.setProperty("--scene-scrim", String(Math.min(0.34, Math.max(0.1, (b.centre - 0.3) * 0.7)).toFixed(2)));
    };
    const ok3 = oklabPalette(preset, palette);
    const push = () => {
      const s = useBridge.getState();
      const loc = s.location ?? defaultLocation();
      const sun = skyAt(effectiveTime(s), loc.lat, loc.lon).sunAltitude;
      // a little dimmer after dark; shapes and colours stay the same
      const dim = sun > 0 ? 1 : sun > -0.2 ? 1 - (-sun / 0.2) * 0.12 : 0.88;
      r.set({ shader: preset.shader, palette: ok3, speed: preset.speed, rain: effectiveWeather(s).rain, dim, moving: moving && !reducedMotion() });
    };
    const resize = () => r.resize(window.innerWidth, window.innerHeight);
    const onVis = () => (document.visibilityState === "visible" ? r.start() : r.stop());
    push();
    resize();
    const unsub = useBridge.subscribe(push);
    const timer = window.setInterval(push, 60_000);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      unsub();
      window.clearInterval(timer);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      r.dispose();
    };
  }, [palette, preset, moving]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden" style={{ background: preset.css }} role="img" aria-label={`場景：${preset.name}`}>
      {/* the still CSS picture shows first and stays when WebGL isn't there */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full transition-opacity duration-700 ease-out" style={{ opacity: gl ? 1 : 0 }} aria-hidden />
      <div className="nook-scrim pointer-events-none absolute inset-0" />
    </div>
  );
}

/** Preview tile: one still frame of the real shader (the CSS stand-in until it's drawn, or without WebGL). */
export function GradientThumb({ preset }: { preset: GradientPreset }) {
  const palette = usePalette(preset);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    // after paint, one tile at a time: a panel full of them never blocks the click that opened it
    const id = window.setTimeout(() => setUrl(renderThumb(`${preset.id}:${palette.join()}`, { shader: preset.shader, palette: oklabPalette(preset, palette), speed: preset.speed })), 30);
    return () => window.clearTimeout(id);
  }, [preset, palette]);
  return <span className="block aspect-video bg-cover bg-center" style={url ? { backgroundImage: `url(${url})` } : { background: preset.css }} aria-hidden />;
}
