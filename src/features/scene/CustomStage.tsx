"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useBridge } from "@/engines/bridge/store";
import { useMountedTranslations } from "@/engines/scene/text-hooks";
import { useSceneUrl } from "@/lib/scenes/blobs";
import { focusPosition } from "@/lib/scenes/geometry";
import { useScenes } from "@/lib/scenes/store";
import { customUuid, type SceneMeta } from "@/lib/scenes/types";
import { useSessionUser } from "@/lib/auth/session-client";
import { useMedia } from "@/lib/useMedia";

/** the shade over the whole picture at full "dim"; 0 means none beyond the soft one behind the clock */
const MAX_DIM = 0.6;
/** brighter than this, the type turns dark (white type on a pale picture is unreadable) */
const PALE = 0.6;
const DARK_INK = "#22262e";

/** how bright the picture looks once the person's own dimming is on it */
export const effectiveBrightness = (m: Pick<SceneMeta, "brightness" | "dim">) => m.brightness * (1 - m.dim * MAX_DIM);

/** One of the person's own pictures or videos as the backdrop. Until its bytes are here, the default scene (or its thumbnail) stands in. */
export function CustomStage({ sceneId, fallback }: { sceneId: string; fallback: ReactNode }) {
  const id = customUuid(sceneId);
  const meta = useScenes((s) => s.scenes.find((m) => m.id === id));
  const ready = useScenes((s) => s.ready);
  const deleted = useScenes((s) => s.gone.has(id));
  const synced = useScenes((s) => s.synced);
  const signedIn = !!useSessionUser((s) => s.user);
  // gone for good: deleted, or nowhere to get it from (signed out) or the account does not know it
  const missing = ready && !meta && (deleted || !signedIn || synced);
  useEffect(() => {
    if (missing) useBridge.getState().setScene(DEFAULT);
  }, [missing]);
  if (!ready) return <div className="fixed inset-0 z-0 bg-black" aria-hidden />;
  if (!meta) return <>{fallback}</>;
  return <Picture key={meta.id} meta={meta} fallback={fallback} />;
}

/** what stands in for a scene that is not here (the same one a fresh visit opens with) */
const DEFAULT = "rainy-window";

function Picture({ meta, fallback }: { meta: SceneMeta; fallback: ReactNode }) {
  const tt = useMountedTranslations("scene");
  const animate = useBridge((s) => s.sceneMotion);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const moving = animate && !reduced;
  const live = (meta.animated || meta.kind === "video") && moving;
  const still = meta.animated || meta.kind === "video" ? !live : true;
  const full = useSceneUrl(meta.id, "full");
  const thumb = useSceneUrl(meta.id, "thumb");
  const [shown, setShown] = useState(false);
  // a moment of black while the device's copy is read, before a stand-in is worth showing
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setWaited(true), 500);
    return () => window.clearTimeout(t);
  }, []);

  // the real file is wanted; until it is here the thumbnail stands in, and with neither, the default scene
  const src = still && meta.kind === "video" ? null : still && meta.animated ? null : (full ?? thumb);
  const video = meta.kind === "video" && full;
  const common = "absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out";
  const style = { objectPosition: focusPosition(meta.focusX, meta.focusY), imageRendering: meta.pixelated ? ("pixelated" as const) : undefined, opacity: shown ? 1 : 0 };
  const haveAnything = !!(video || src || (still && meta.animated && (full || thumb)));

  // the room's light, the soft shade behind the clock and (on a pale picture) dark type
  const bright = effectiveBrightness(meta);
  useEffect(() => {
    // while the default scene stands in, it sets the room's light itself
    if (!haveAnything) return;
    const root = document.documentElement;
    const dark = bright > PALE;
    root.style.setProperty("--scene-bright", bright.toFixed(2));
    root.style.setProperty("--scene-scrim", String(Math.min(0.34, Math.max(0.1, (bright - 0.3) * 0.7))));
    root.dataset.inkScene = meta.id;
    if (dark) {
      root.dataset.ink = "dark";
      root.style.setProperty("--scene-ink", DARK_INK);
      root.style.setProperty("--scene-light", darker(meta.light));
    } else {
      delete root.dataset.ink;
      root.style.setProperty("--scene-light", meta.light);
    }
    return () => {
      delete root.dataset.ink;
      delete root.dataset.inkScene;
    };
  }, [bright, meta.id, meta.light, haveAnything]);

  return (
    <>
      {!haveAnything && (waited ? fallback : <div className="fixed inset-0 z-0 bg-black" aria-hidden />)}
      <div className="fixed inset-0 z-0 overflow-hidden bg-black" role="img" aria-label={tt("aria", { name: meta.name })} hidden={!haveAnything}>
        {video ? (
          <video
            key={full}
            className={common}
            style={style}
            src={full ?? undefined}
            poster={thumb ?? undefined}
            autoPlay={live}
            muted
            loop
            playsInline
            preload="auto"
            onLoadedData={() => setShown(true)}
          />
        ) : still && meta.animated && (full || thumb) ? (
          <FirstFrame url={full ?? thumb!} className={common} style={style} onReady={() => setShown(true)} />
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={common} style={style} src={src} alt="" onLoad={() => setShown(true)} />
        ) : null}
        {meta.dim > 0 && <div className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: meta.dim * MAX_DIM }} />}
        <div className="nook-scrim pointer-events-none absolute inset-0" />
      </div>
    </>
  );
}

/** An animated picture held still (reduced motion, or animation turned off): its first frame, drawn once. */
function FirstFrame({ url, className, style, onReady }: { url: string; className: string; style: React.CSSProperties; onReady: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = ref.current;
      const g = c?.getContext("2d");
      if (!c || !g) return;
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      g.drawImage(img, 0, 0);
      onReady();
    };
    img.src = url;
  }, [url, onReady]);
  return <canvas ref={ref} className={className} style={style} />;
}

/** the picture's light colour made dark enough to read on a pale picture */
function darker(light: string): string {
  const m = /^hsl\((\d+) (\d+)%/.exec(light);
  return m ? `hsl(${m[1]} ${Math.min(Number(m[2]), 60)}% 28%)` : "#3c4a5e";
}
