"use client";

import { getGradient, hexToOklab, isGradient } from "@/engines/scene/gradient/presets";
import { renderThumb } from "@/engines/scene/gradient/renderer";
import { getSpriteScene, isMinimal } from "@/engines/scene/sprite/scenes";
import { cn } from "@yuhuanowo/yunui";

/** Any scene's preview as a CSS background (pixel art, a generated gradient, or 極簡's charcoal). */
export function sceneThumbStyle(id: string): React.CSSProperties {
  if (isMinimal(id)) return { background: "radial-gradient(60% 80% at 5% 20%, transparent 40%, rgb(255 255 255 / .06) 41%, transparent 43%), rgb(20 20 20)" };
  if (isGradient(id)) {
    const g = getGradient(id);
    // the real shader's still frame (cached); its CSS stand-in without WebGL
    const url = typeof document === "undefined" ? null : renderThumb(`${g.id}:${g.palette.join()}`, { shader: g.shader, palette: g.palette.map(hexToOklab), speed: g.speed });
    return url ? { backgroundImage: `url(${url})`, backgroundSize: "cover", backgroundPosition: "center" } : { background: g.css };
  }
  return { backgroundImage: `url(${getSpriteScene(id).thumb})`, backgroundSize: "cover", backgroundPosition: "center", imageRendering: "pixelated" };
}

export function SceneThumb({ id, className }: { id: string; className?: string }) {
  return <span className={cn("block", className)} style={sceneThumbStyle(id)} aria-hidden />;
}
