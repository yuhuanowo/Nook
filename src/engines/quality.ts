"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { useBridge } from "./bridge/store";

/*
 * How much the room draws, so a weak machine (no GPU, a few cores, little memory) stays usable. The setting
 * (外觀 → 畫面品質) is auto, high, medium or low; auto guesses from the hardware and steps down while it runs if
 * frames take too long. The level is on <html data-quality> for CSS (no frosted glass on low) and read by the scenes
 * (how many pixels they draw, how often a pixel scene redraws its rain).
 */

export type Level = "high" | "medium" | "low";
const ORDER: Level[] = ["high", "medium", "low"];

/** A guess from what the browser says about the machine: a software renderer is low whatever else it has. */
export function detectLevel(info: { renderer: string | null; cores?: number; memoryGb?: number }): Level {
  if (info.renderer === null) return "low"; // no WebGL at all
  if (/swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i.test(info.renderer)) return "low";
  const cores = info.cores ?? 4;
  const mem = info.memoryGb ?? 8;
  if (cores <= 2 || mem <= 2) return "low";
  if (cores <= 4 || mem <= 4) return "medium";
  return "high";
}

function machine() {
  let renderer: string | null = null;
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    renderer = null;
  }
  return { renderer, cores: navigator.hardwareConcurrency, memoryGb: (navigator as { deviceMemory?: number }).deviceMemory };
}

/** The level in force: the setting, or (auto) the guess, stepped down if frames proved slow. */
export const useQuality = create<{ detected: Level; steppedDown: number; level: Level }>(() => ({ detected: "high", steppedDown: 0, level: "high" }));

const resolve = (setting: "auto" | Level, detected: Level, steppedDown: number): Level => (setting !== "auto" ? setting : ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(detected) + steppedDown)]);

/** How many device pixels a full-screen canvas gets per CSS pixel at a level. */
export const pixelRatioFor = (level: Level, dpr: number) => (level === "high" ? dpr : level === "medium" ? Math.min(dpr, 1.5) : 1);

/** Mounted once in the room: guesses, watches frame times on auto, keeps <html data-quality> current. */
export function useQualityLevel() {
  useEffect(() => {
    const detected = detectLevel(machine());
    const apply = () => {
      const q = useQuality.getState();
      const level = resolve(useBridge.getState().quality, q.detected, q.steppedDown);
      if (level !== q.level) useQuality.setState({ level });
      document.documentElement.dataset.quality = level;
    };
    useQuality.setState({ detected });
    apply();
    const off = useBridge.subscribe((s, prev) => s.quality !== prev.quality && apply());

    // auto: three slow 2-second windows in a row (frames over ~40 ms on average) step it down once more
    let raf = 0;
    let frames = 0;
    let since = performance.now();
    let slow = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      frames++;
      if (now - since < 2000) return;
      const avg = (now - since) / frames;
      frames = 0;
      since = now;
      if (document.visibilityState !== "visible" || useBridge.getState().quality !== "auto") return void (slow = 0);
      slow = avg > 40 ? slow + 1 : 0;
      if (slow >= 3 && useQuality.getState().level !== "low") {
        slow = 0;
        useQuality.setState((q) => ({ steppedDown: q.steppedDown + 1 }));
        apply();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, []);
}
