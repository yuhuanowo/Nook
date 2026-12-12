"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { defaultLocation, effectiveTime, effectiveWeather, skyAt } from "@/engines/bridge/derive";
import { useBridge } from "@/engines/bridge/store";
import { getGradient, gradientBrightness, gradientCss, type GradientPreset } from "@/engines/scene/gradient/presets";
import { GradientRenderer, hexToVec } from "@/engines/scene/gradient/renderer";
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

/** The 主色 preset: four steps of the room's accent scale, deep to bright. */
function accentColors(accent: string): GradientPreset["colors"] | null {
  const s = getComputedStyle(document.documentElement);
  // deep → bright, stopping short of the palest steps so white type stays readable on top
  const steps = [100, 300, 700, 900].map((k) => s.getPropertyValue(`--scheme-${accent}-${k}`).trim());
  if (steps.some((x) => !x)) return null;
  const hex = steps.map(toHex);
  return hex.every(Boolean) ? (hex as GradientPreset["colors"]) : null;
}

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A generated backdrop (gradient:<id>): a live gradient on the GPU, or its still picture without WebGL. */
export function GradientStage({ sceneId }: { sceneId: string }) {
  const preset = getGradient(sceneId);
  const accent = useRoomPrefs((s) => s.accent);
  const moving = useBridge((s) => s.sceneMotion);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gl, setGl] = useState<boolean | null>(null);
  const [fromAccent, setFromAccent] = useState<GradientPreset["colors"] | null>(null);
  const isAccent = preset.id === "accent";
  const colors = useMemo(() => (isAccent && fromAccent) || preset.colors, [isAccent, fromAccent, preset]);

  // the 主色 preset follows the accent (read a frame later, once the theme has been applied)
  useEffect(() => {
    if (!isAccent) return;
    const id = requestAnimationFrame(() => setFromAccent(accentColors(accent)));
    return () => cancelAnimationFrame(id);
  }, [isAccent, accent]);

  // what the rest of the room reads from the backdrop: its light, how bright it is, how much shade behind the clock
  useEffect(() => {
    const root = document.documentElement;
    const bright = gradientBrightness(colors);
    root.style.setProperty("--scene-light", preset.id === "accent" ? colors[3] : preset.light);
    root.style.setProperty("--scene-bright", bright.toFixed(2));
    root.style.setProperty("--scene-scrim", String(Math.min(0.34, Math.max(0.1, (bright - 0.3) * 0.7))));
  }, [colors, preset]);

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
    setGl(!!r);
    if (!r) return;
    const push = () => {
      const s = useBridge.getState();
      const loc = s.location ?? defaultLocation();
      const sun = skyAt(effectiveTime(s), loc.lat, loc.lon).sunAltitude;
      // a little dimmer after dark; the shapes and colours stay the same
      const dim = sun > 0 ? 1 : sun > -0.2 ? 1 - (-sun / 0.2) * 0.15 : 0.85;
      r.set({ colors: colors.map(hexToVec), motion: preset.motion, speed: preset.speed, rain: effectiveWeather(s).rain, dim, moving: moving && !reducedMotion() });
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
  }, [colors, preset, moving]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden" style={{ background: gradientCss(colors, preset.motion) }} role="img" aria-label={`場景：${preset.name}`}>
      {/* the still CSS picture shows first and stays when WebGL isn't there */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full transition-opacity duration-700 ease-out" style={{ opacity: gl ? 1 : 0 }} aria-hidden />
      <div className="nook-scrim pointer-events-none absolute inset-0" />
    </div>
  );
}

/** Preview tile: the preset's still picture. */
export function GradientThumb({ preset }: { preset: GradientPreset }) {
  return <span className="block aspect-video" style={{ background: gradientCss(preset.colors, preset.motion) }} aria-hidden />;
}
