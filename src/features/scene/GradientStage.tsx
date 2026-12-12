"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MeshGradient } from "@paper-design/shaders-react";
import type { PaperShaderElement } from "@paper-design/shaders";
import { defaultLocation, effectiveTime, effectiveWeather, skyAt } from "@/engines/bridge/derive";
import { useBridge } from "@/engines/bridge/store";
import { getGradient, gradientBrightness, gradientCss, liftChroma, mixColors, type GradientPreset } from "@/engines/scene/gradient/presets";
import { useRoomPrefs } from "@/features/room/store";

/**
 * A generated backdrop (gradient:<id>): an abstract colour field drawn by Paper Shaders'
 * MeshGradient (loaded only with this scene). Around it, what the room needs from a backdrop:
 * - the colours (主色 from the accent; 棉花 eases to its night colours after dark);
 * - motion off (會動 or the system's reduced motion) = one still frame;
 * - how bright it really is (sampled from the drawn pixels) for StandBy's glass and the shade
 *   behind the clock;
 * - fewer pixels when the machine can't keep up (Paper stretches smoothly; grain hides it);
 * - rain outside greys it a little; after dark it dims a little.
 * Paper stops drawing when the tab is hidden or the canvas is off screen.
 */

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

/** The 主色 preset: five steps of the room's accent scale, chroma lifted (dark mode mutes it). */
function accentColors(accent: string): string[] | null {
  if (typeof document === "undefined") return null;
  const s = getComputedStyle(document.documentElement);
  // deep, mid, deep again, bright, light: two dark spots give it depth; the palest step would wash it out
  const steps = [100, 700, 300, 900, 1100].map((k) => s.getPropertyValue(`--scheme-${accent}-${k}`).trim());
  if (steps.some((x) => !x)) return null;
  const hex = steps.map(toHex);
  return hex.every(Boolean) ? liftChroma(hex as string[], 1.3) : null;
}

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 0 by day, 1 at night, easing through dusk (sun from +4° to −6°) */
const nightness = (sunAlt: number) => Math.min(1, Math.max(0, (0.07 - sunAlt) / 0.175));

/** sun altitude (radians) where you are, re-read every minute */
function useSun() {
  const [sun, setSun] = useState(0.5);
  useEffect(() => {
    const read = () => {
      const s = useBridge.getState();
      const loc = s.location ?? defaultLocation();
      setSun(skyAt(effectiveTime(s), loc.lat, loc.lon).sunAltitude);
    };
    read();
    const id = window.setInterval(read, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return sun;
}

/** The colours a preset paints with right now. */
export function usePresetColors(preset: GradientPreset, sun = 0.5) {
  const accent = useRoomPrefs((s) => s.accent);
  const [fromAccent, setFromAccent] = useState<string[] | null>(null);
  const isAccent = preset.id === "accent";
  // read a frame later, once the theme for this accent has been applied
  useEffect(() => {
    if (!isAccent) return;
    const id = requestAnimationFrame(() => setFromAccent(accentColors(accent)));
    return () => cancelAnimationFrame(id);
  }, [isAccent, accent]);
  const night = preset.night ? Math.round(nightness(sun) * 20) / 20 : 0;
  return useMemo(() => {
    if (isAccent && fromAccent) return fromAccent;
    return preset.night && night > 0 ? mixColors(preset.colors, preset.night, night) : preset.colors;
  }, [isAccent, fromAccent, preset, night]);
}

/** pixel budgets, high to low: the field is soft, so fewer pixels stretched still look right */
const BUDGETS = [1920 * 1200, 1280 * 800, 900 * 560];

/** follow the system's reduced-motion setting */
function useReducedMotion() {
  return useSyncExternalStore(
    (f) => {
      const q = matchMedia("(prefers-reduced-motion: reduce)");
      q.addEventListener("change", f);
      return () => q.removeEventListener("change", f);
    },
    reducedMotion,
    () => false,
  );
}

export function GradientStage({ sceneId }: { sceneId: string }) {
  const preset = getGradient(sceneId);
  const motionOn = useBridge((s) => s.sceneMotion);
  const reduced = useReducedMotion();
  const moving = motionOn && !reduced;
  const rain = useBridge((s) => effectiveWeather(s).rain);
  const sun = useSun();
  const colors = usePresetColors(preset, sun);
  const ref = useRef<PaperShaderElement>(null);
  const [level, setLevel] = useState(0);

  // what the rest of the room reads from the backdrop: its light, how bright it is, how much shade
  // behind the clock — a first guess from the colours, then what the picture really measures
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--scene-light", preset.id === "accent" ? colors[3] : preset.light);
    const guess = gradientBrightness(colors);
    root.style.setProperty("--scene-bright", guess.toFixed(2));
    root.style.setProperty("--scene-scrim", String(Math.min(0.34, Math.max(0.1, (guess - 0.3) * 0.7))));
  }, [colors, preset]);

  useEffect(() => {
    const root = document.documentElement;
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const measure = () => {
      const canvas = ref.current?.paperShaderMount?.canvasElement;
      if (!probe || !canvas || !canvas.width) return;
      probe.canvas.width = 12;
      probe.canvas.height = 8;
      try {
        probe.drawImage(canvas, 0, 0, 12, 8);
      } catch {
        return;
      }
      const d = probe.getImageData(0, 0, 12, 8).data;
      let all = 0;
      let centre = 0;
      let n = 0;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 12; x++) {
          const i = (y * 12 + x) * 4;
          const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
          all += l;
          if (x >= 3 && x <= 8 && y >= 2 && y <= 5) {
            centre += l;
            n++;
          }
        }
      root.style.setProperty("--scene-bright", (all / 96).toFixed(2));
      root.style.setProperty("--scene-scrim", Math.min(0.34, Math.max(0.1, (centre / n - 0.3) * 0.7)).toFixed(2));
    };
    const first = window.setTimeout(measure, 900);
    const id = window.setInterval(measure, 5000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [colors]);

  // pale presets take dark type while it's light out (like the pale pixel scenes)
  useEffect(() => {
    const root = document.documentElement;
    if (preset.ink && sun > 0) {
      root.dataset.ink = "dark";
      root.dataset.inkScene = sceneId;
      root.style.setProperty("--scene-ink", preset.ink.color);
      root.style.setProperty("--scene-light", preset.ink.accent);
    } else if (root.dataset.inkScene === sceneId) {
      delete root.dataset.ink;
      delete root.dataset.inkScene;
    }
    return () => {
      if (root.dataset.inkScene === sceneId) {
        delete root.dataset.ink;
        delete root.dataset.inkScene;
      }
    };
  }, [preset, sceneId, sun]);

  // the machine can't keep up (two slow 2-second windows after a warm-up): draw fewer pixels
  useEffect(() => {
    if (!moving || level >= BUDGETS.length - 1) return;
    let raf = 0;
    let start = 0;
    let frames = 0;
    let slow = 0;
    const warm = performance.now() + 2500;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now < warm || document.visibilityState !== "visible") return;
      if (!start) start = now;
      frames++;
      if (now - start >= 2000) {
        const fps = (frames * 1000) / (now - start);
        slow = fps < 40 ? slow + 1 : 0;
        if (ref.current) ref.current.dataset.fps = String(Math.round(fps));
        start = now;
        frames = 0;
        if (slow >= 2) setLevel((l) => Math.min(BUDGETS.length - 1, l + 1));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [moving, level]);

  const mo = preset.motion;
  const night = sun > 0 ? 0 : Math.min(1, -sun / 0.2);
  return (
    <div className="fixed inset-0 z-0 overflow-hidden" style={{ background: gradientCss(colors) }} role="img" aria-label={`場景：${preset.name}`}>
      <MeshGradient
        ref={ref}
        className="absolute inset-0"
        style={{ width: "100%", height: "100%" }}
        colors={colors}
        distortion={mo.distortion}
        swirl={mo.swirl}
        grainMixer={mo.grainMixer}
        grainOverlay={mo.grainOverlay}
        speed={moving ? mo.speed : 0}
        frame={mo.frame}
        rotation={mo.rotation}
        minPixelRatio={1}
        maxPixelCount={BUDGETS[level]}
        // the drawn pixels are read back (a few, every few seconds) to know how bright it is
        webGlContextAttributes={{ preserveDrawingBuffer: true, antialias: false, powerPreference: "low-power" }}
        data-budget={BUDGETS[level]}
      />
      {/* rain outside: a cool grey veil; after dark (presets without night colours): a little dimmer */}
      <div className="pointer-events-none absolute inset-0 transition-opacity duration-[3000ms]" style={{ background: "rgb(28 34 44)", opacity: rain * 0.22 }} />
      {!preset.night && <div className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-[3000ms]" style={{ opacity: night * 0.12 }} />}
      <div className="nook-scrim pointer-events-none absolute inset-0" />
    </div>
  );
}

/** Preview tile: a still CSS picture of the preset's colours. */
export function GradientThumb({ preset }: { preset: GradientPreset }) {
  const colors = usePresetColors(preset);
  return <span className="block aspect-video" style={{ background: gradientCss(colors) }} aria-hidden />;
}
