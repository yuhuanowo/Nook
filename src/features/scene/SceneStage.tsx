"use client";

import { useEffect, useRef, useState } from "react";
import { useMountedTranslations, useSceneText } from "@/engines/scene/text-hooks";
import { effectiveTime, effectiveWeather, skyAt, defaultLocation } from "@/engines/bridge/derive";
import { bridgeEvents, useBridge } from "@/engines/bridge/store";
import { SpritePlayer, type Placement } from "@/engines/scene/sprite/player";
import { getSpriteScene, isMinimal } from "@/engines/scene/sprite/scenes";
import { isLocalScene, localFile, localName, localSrc, readPicture } from "@/engines/scene/local";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { clientId, useRoomLive } from "@/features/rooms/store";
import type { SoundId } from "@/engines/bridge/types";
import { SoundSpot } from "./SoundSpot";
import { IconButton, Spinner, cn } from "@yuhuanowo/yunui";
import type { Hotspot, SpriteScene } from "@/engines/scene/sprite/types";
import { isGradient } from "@/engines/scene/gradient/presets";
import dynamic from "next/dynamic";

// the colour-field renderer (Paper Shaders) loads only when a generated backdrop is chosen
const GradientStage = dynamic(() => import("./GradientStage").then((m) => m.GradientStage), { ssr: false });

/** The backdrop: the minimal contour page, a generated gradient, or a pixel scene. Tells CSS which via <html data-backdrop>. */
export function SceneStage() {
  const sceneId = useBridge((s) => s.sceneId);
  const minimal = isMinimal(sceneId);
  useEffect(() => {
    document.documentElement.dataset.backdrop = minimal ? "minimal" : "scene";
  }, [minimal]);
  if (minimal) return <MinimalBackdrop />;
  if (isGradient(sceneId)) return <GradientStage key={sceneId} sceneId={sceneId} />;
  if (isLocalScene(sceneId)) return <LocalStage key={sceneId} file={localFile(sceneId)} />;
  return <SpriteStage sceneId={sceneId} />;
}

/** A local-only animated picture (GIF/WebP/video), cropped to cover, kept pixel-crisp. */
function LocalStage({ file }: { file: string }) {
  const tt = useMountedTranslations("scene");
  const [ready, setReady] = useState(false);
  const src = localSrc(file);
  const video = /\.(mp4|webm)$/i.test(file);
  const cls = "absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out [image-rendering:pixelated]";
  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-black" role="img" aria-label={tt("aria", { name: localName(file) })}>
      {video ? (
        <video className={cls} style={{ opacity: ready ? 1 : 0 }} src={src} autoPlay muted loop playsInline onCanPlay={() => setReady(true)} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={cls}
          style={{ opacity: ready ? 1 : 0 }}
          src={src}
          alt=""
          onLoad={(e) => {
            const { light, brightness } = readPicture(e.currentTarget);
            const root = document.documentElement.style;
            root.setProperty("--scene-light", light);
            root.setProperty("--scene-bright", brightness.toFixed(2));
            // pale pictures get a deeper shade behind the clock (0.12 on dark art, up to ~0.45 on bright skies)
            root.setProperty("--scene-scrim", String(Math.min(0.34, Math.max(0.1, (brightness - 0.3) * 0.7))));
            setReady(true);
          }}
        />
      )}
      <div className="nook-scrim pointer-events-none absolute inset-0" />
    </div>
  );
}

/** Charcoal with a few hand-wavy contour rings, like a topographic map left on the desk. */
function MinimalBackdrop() {
  useEffect(() => document.documentElement.style.setProperty("--scene-bright", "0.1"), []);
  return (
    <div className="nook-minimal fixed inset-0 z-0 overflow-hidden" aria-hidden>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
        {CONTOURS.map((d, i) => (
          <path key={i} d={d} fill="none" stroke="rgb(255 255 255 / .09)" strokeWidth={1.2} />
        ))}
      </svg>
    </div>
  );
}

/** Two "hills" of nested, gently irregular closed curves (deterministic, no assets). */
const CONTOURS = (() => {
  const hills = [
    { cx: 140, cy: 300, rings: 9, r0: 70, step: 46, seed: 1.7 },
    { cx: 1520, cy: 820, rings: 8, r0: 60, step: 52, seed: 4.2 },
  ];
  const out: string[] = [];
  for (const h of hills) {
    for (let k = 0; k < h.rings; k++) {
      const r = h.r0 + k * h.step;
      const pts: string[] = [];
      for (let i = 0; i <= 96; i++) {
        const t = (i / 96) * Math.PI * 2;
        const wob = 1 + 0.16 * Math.sin(2 * t + h.seed + k * 0.15) + 0.07 * Math.sin(5 * t + h.seed * 2 - k * 0.1) + 0.03 * Math.sin(9 * t + k);
        pts.push(`${(h.cx + Math.cos(t) * r * wob * 1.25).toFixed(1)},${(h.cy + Math.sin(t) * r * wob).toFixed(1)}`);
      }
      out.push(`M${pts.join("L")}Z`);
    }
  }
  return out;
})();

/** Dark type on pale art while it's light out; white type (and the scene's own light) otherwise. */
function applyInk(scene: SpriteScene, dl: number) {
  const root = document.documentElement;
  // two thresholds so twilight doesn't flicker between dark and white type
  const was = root.dataset.ink === "dark" && root.dataset.inkScene === scene.id;
  const dark = !!scene.ink && (was ? dl > 0.45 : dl > 0.6);
  if ((root.dataset.ink === "dark") === dark && root.dataset.inkScene === scene.id) return;
  root.dataset.inkScene = scene.id;
  if (dark) {
    root.dataset.ink = "dark";
    root.style.setProperty("--scene-ink", scene.ink!.color);
    root.style.setProperty("--scene-light", scene.ink!.accent);
  } else {
    delete root.dataset.ink;
    root.style.setProperty("--scene-light", scene.light);
  }
}

/** Full-bleed pixel scene + hotspots. Spec: docs/research/ui-study.md §3.1, §3.3. */
function SpriteStage({ sceneId }: { sceneId: string }) {
  const st = useSceneText();
  const tt = useMountedTranslations("scene");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scene = getSpriteScene(sceneId);
  useEffect(() => {
    document.documentElement.style.setProperty("--scene-light", scene.light);
    document.documentElement.style.setProperty("--scene-scrim", String(Math.min(0.5, scene.dim * 1.6)));
    // how bright the picture is overall (from its thumbnail): StandBy's glass behind widgets deepens on pale scenes
    const img = new Image();
    img.onload = () => document.documentElement.style.setProperty("--scene-bright", readPicture(img).brightness.toFixed(2));
    img.src = scene.thumb;
  }, [scene]);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const player = new SpritePlayer(canvas, scene, setPlacement);
    let alive = true;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const push = () => {
      const s = useBridge.getState();
      const loc = s.location ?? defaultLocation();
      const sky = skyAt(effectiveTime(s), loc.lat, loc.lon);
      player.setInput({ rain: effectiveWeather(s).rain, light: s.lampOn, sunAlt: (sky.sunAltitude * 180) / Math.PI });
      applyInk(scene, player.daylightNow);
    };
    const resize = () => {
      setSize({ w: window.innerWidth, h: window.innerHeight });
      player.resize({ width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 });
    };
    const onPointer = (e: PointerEvent) => {
      if (reduced) return;
      player.setInput({ px: e.clientX / window.innerWidth - 0.5, py: e.clientY / window.innerHeight - 0.5 });
    };
    const onVis = () => (document.visibilityState === "visible" ? player.start() : player.stop());

    player
      .load()
      .then(() => {
        if (!alive) return;
        push();
        resize();
        player.start();
        setReady(true);
      })
      .catch(() => setReady(true));

    const unsub = useBridge.subscribe(push);
    const timer = window.setInterval(push, 30_000); // time of day drifts
    // the type follows the picture as it eases between day and night
    const inkTimer = window.setInterval(() => player.ready && applyInk(scene, player.daylightNow), 300);
    const offEvents = bridgeEvents.on((e) => {
      if (e.type === "thunder") player.strike();
    });
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      player.stop();
      unsub();
      offEvents();
      window.clearInterval(timer);
      window.clearInterval(inkTimer);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVis);
      delete document.documentElement.dataset.ink;
      delete document.documentElement.dataset.inkScene;
    };
  }, [scene]);

  const clockRect = useClockRect();
  const runHotspot = (h: Hotspot) => {
    const b = useBridge.getState();
    if (h.action === "lamp") b.toggleLamp();
    if (h.action === "window") b.toggleWindow();
    if (h.action === "tasks") useRoomUi.getState().openPanel("tasks");
    if (h.action === "timer") {
      useRoomPrefs.getState().set({ mode: "focus" });
      if (useTimer.getState().status !== "running") timer.start();
    }
    bridgeEvents.emit({ type: "hotspot", sceneId: scene.id, hotspotId: h.id });
  };

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-black">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full transition-opacity duration-700 ease-out"
        style={{ opacity: ready ? 1 : 0, imageRendering: "pixelated" }}
        role="img"
        aria-label={tt("aria", { name: st(`sprites.${scene.id}`) })}
      />
      <div className="nook-scrim pointer-events-none absolute inset-0" />
      {!ready && (
        <div className="absolute inset-0 grid place-items-center" aria-hidden>
          <Spinner />
        </div>
      )}
      {ready &&
        placement &&
        scene.hotspots.map((h, i) => {
          const x = placement.offsetX + h.x * placement.scale;
          const y = placement.offsetY + h.y * placement.scale;
          if (x < 14 || y < 14 || x > size.w - 14 || y > size.h - 14) return null;
          // only where the clock actually is (measured), not a fixed box in the middle
          if (clockRect && x > clockRect.left - 20 && x < clockRect.right + 20 && y > clockRect.top - 20 && y < clockRect.bottom + 20) return null;
          const icon = <Sparkle px={Math.max(2, Math.round(placement.scale * 0.75))} delay={-i * 1.3} />;
          if (h.action === "sound" && h.sound) return <SoundSpot key={h.id} sound={h.sound as SoundId} label={st(`hotspots.${scene.id}.${h.id}`)} x={x} y={y} icon={icon} />;
          return (
            <IconButton
              key={h.id}
              data-nook-ui
              label={st(`hotspots.${scene.id}.${h.id}`)}
              onClick={() => runHotspot(h)}
              icon={icon}
              className="nook-ui nook-enter nook-spot absolute -translate-x-1/2 -translate-y-1/2 rounded-md p-2 hover:bg-transparent [animation-delay:900ms] [&:hover_.nook-sparkle]:opacity-100"
              style={{ left: Math.round(x), top: Math.round(y) }}
            />
          );
        })}
      {ready && placement && <Presence anchors={scene.presence ?? []} placement={placement} />}
    </div>
  );
}

/** A four-point pixel sparkle in the room's own light, drawn on the art's pixel grid. */
function Sparkle({ px, delay }: { px: number; delay: number }) {
  const cells = [
    [1, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [1, 2],
  ];
  return (
    <span className="nook-sparkle relative block" style={{ width: px * 3, height: px * 3, animationDelay: `${delay}s` }}>
      {cells.map(([cx, cy]) => (
        <i key={`${cx}${cy}`} className="absolute bg-[var(--scene-light)]" style={{ left: cx * px, top: cy * px, width: px, height: px, opacity: cx === 1 && cy === 1 ? 1 : 0.7 }} />
      ))}
    </span>
  );
}

const LIGHT = {
  focus: "bg-[#ffcf8a] shadow-[0_0_14px_4px_rgba(255,180,90,.75)] animate-[nook-flicker_3.2s_ease-in-out_infinite]",
  break: "bg-[#9fb8e8] shadow-[0_0_10px_3px_rgba(140,170,230,.45)] opacity-70",
  idle: "bg-white/70 shadow-[0_0_8px_2px_rgba(255,255,255,.3)] opacity-50",
} as const;

/** Other people in the study room, as small lights placed at the scene's anchors. */
function Presence({ anchors, placement }: { anchors: { x: number; y: number }[]; placement: Placement }) {
  const tt = useMountedTranslations("scene");
  const room = useRoomLive((s) => s.room);
  if (!room || !anchors.length) return null;
  const me = clientId();
  const others = room.members.filter((m) => m.id !== me).sort((a, b) => a.joinedAt - b.joinedAt);
  const px = Math.max(3, Math.round(placement.scale * 1.4));
  return (
    <>
      {others.slice(0, anchors.length).map((m, i) => {
        const a = anchors[i];
        return (
          <span
            key={m.id}
            className="nook-ui group absolute -translate-x-1/2 -translate-y-1/2 p-2"
            style={{ left: placement.offsetX + a.x * placement.scale, top: placement.offsetY + a.y * placement.scale }}
            title={tt("presence", { name: m.name, state: tt(`light.${m.state}`) })}
          >
            <span className={cn("block rounded-[1px] transition-all duration-1000", LIGHT[m.state])} style={{ width: px, height: px, animationDelay: `${-i * 0.7}s` }} />
          </span>
        );
      })}
    </>
  );
}

/** Where the clock (or timer) is drawn right now, so spots never sit on top of it. */
function useClockRect() {
  const [r, setR] = useState<DOMRect | null>(null);
  useEffect(() => {
    const read = () => {
      const els = [...document.querySelectorAll<HTMLElement | SVGElement>(".nook-stage [role=timer], .nook-stage svg[role=img]")];
      // the digits themselves: a <p> face is as wide as the screen, its children are not
      const box = (e: Element) => {
        const kids = [...e.children];
        if (!kids.length || e.tagName.toLowerCase() === "svg") return e.getBoundingClientRect();
        const rs = kids.map((k) => k.getBoundingClientRect());
        const l = Math.min(...rs.map((x) => x.left));
        const t = Math.min(...rs.map((x) => x.top));
        return new DOMRect(l, t, Math.max(...rs.map((x) => x.right)) - l, Math.max(...rs.map((x) => x.bottom)) - t);
      };
      const vis = els.map(box).filter((b) => b.width > 0 && b.right > 0 && b.left < innerWidth);
      const next = vis[0] ?? null;
      setR((cur) => (cur && next && Math.abs(cur.left - next.left) < 2 && Math.abs(cur.top - next.top) < 2 && Math.abs(cur.width - next.width) < 2 ? cur : next));
    };
    read();
    const id = window.setInterval(read, 1000);
    window.addEventListener("resize", read);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", read);
    };
  }, []);
  return r;
}
