"use client";

import { backdropCss, getGradient, isGradient } from "@/engines/scene/gradient/presets";
import { getSpriteScene, isMinimal } from "@/engines/scene/sprite/scenes";
import { useScenes } from "@/lib/scenes/store";
import { customUuid, isCustomScene } from "@/lib/scenes/types";
import { cn } from "@yuhuanowo/yunui";

/** Any scene's preview as a CSS background (pixel art, a generated gradient, or 極簡's charcoal). */
export function sceneThumbStyle(id: string): React.CSSProperties {
  if (isMinimal(id)) return { background: "radial-gradient(60% 80% at 5% 20%, transparent 40%, rgb(255 255 255 / .06) 41%, transparent 43%), rgb(20 20 20)" };
  // the person's own pictures have no sync preview here: a calm swatch in the picture's own light
  if (isCustomScene(id)) {
    const m = useScenes.getState().scenes.find((x) => x.id === customUuid(id));
    return { background: `linear-gradient(135deg, rgb(24 24 30), ${m?.light ?? "rgb(70 70 84)"})` };
  }
  if (isGradient(id)) return { background: backdropCss(getGradient(id)) };
  return { backgroundImage: `url(${getSpriteScene(id).thumb})`, backgroundSize: "cover", backgroundPosition: "center", imageRendering: "pixelated" };
}

export function SceneThumb({ id, className }: { id: string; className?: string }) {
  return <span className={cn("block", className)} style={sceneThumbStyle(id)} aria-hidden />;
}
