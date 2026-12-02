"use client";

import { useEffect, useRef, useState } from "react";
import { daylight, effectiveTime, effectiveWeather, skyAt, DEFAULT_LOCATION } from "@/engines/bridge/derive";
import { bridgeEvents, useBridge } from "@/engines/bridge/store";
import { SpritePlayer, type Placement } from "@/engines/scene/sprite/player";
import { getSpriteScene } from "@/engines/scene/sprite/scenes";
import { BARE } from "@/features/room/ui";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { setSound } from "@/features/mixer/actions";
import { useTimer } from "@/features/timer/store";
import type { SoundId } from "@/engines/bridge/types";
import { Button, cn } from "@yuhuanowo/yunui";
import type { Hotspot } from "@/engines/scene/sprite/types";

/**
 * Full-bleed pixel scene + hotspot rings. Spec: docs/research/ui-study.md §3.1, §3.3.
 */
export function SceneStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneId = useBridge((s) => s.sceneId);
  const scene = getSpriteScene(sceneId);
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
      const loc = s.location ?? DEFAULT_LOCATION;
      const sky = skyAt(effectiveTime(s), loc.lat, loc.lon);
      player.setInput({ rain: effectiveWeather(s).rain, light: s.lampOn, daylight: daylight(sky.sunAltitude) });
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
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [scene]);

  const runHotspot = (h: Hotspot) => {
    const b = useBridge.getState();
    if (h.action === "lamp") b.toggleLamp();
    if (h.action === "window") b.toggleWindow();
    if (h.action === "sound" && h.sound) {
      const id = h.sound as SoundId;
      if ((b.mix[id] ?? 0) > 0.005) {
        const { [id]: _, ...rest } = b.mix;
        b.setMix(rest);
      } else {
        b.setVolume(id, 0.4);
        if (!b.soundOn) setSound(true);
      }
    }
    if (h.action === "tasks") useRoomUi.getState().openPanel("tasks");
    if (h.action === "timer") {
      useRoomPrefs.getState().set({ mode: "focus" });
      if (useTimer.getState().status !== "running") useTimer.getState().start();
    }
    bridgeEvents.emit({ type: "hotspot", sceneId: scene.id, hotspotId: h.id });
  };

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-black">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full transition-opacity duration-1000 ease-in-out"
        style={{ opacity: ready ? 1 : 0, imageRendering: "pixelated" }}
        role="img"
        aria-label={`場景：${scene.name}`}
      />
      <div className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-100" style={{ opacity: scene.dim }} />
      {!ready && (
        <div className="absolute inset-0 grid place-items-center" aria-hidden>
          <span className="size-6 animate-spin rounded-full border-2 border-white/35 border-t-white" />
        </div>
      )}
      {ready &&
        placement &&
        scene.hotspots.map((h, i) => {
          const x = placement.offsetX + h.x * placement.scale;
          const y = placement.offsetY + h.y * placement.scale;
          if (x < 24 || y < 24 || x > size.w - 24 || y > size.h - 24) return null;
          // keep clear of the clock / timer block in the middle
          if (Math.abs(x - size.w / 2) < 280 && Math.abs(y - size.h * 0.47) < 190) return null;
          return (
            <Button
              key={h.id}
              variant="ghost"
              data-nook-ui
              onClick={() => runHotspot(h)}
              aria-label={h.label}
              className={cn(BARE, "nook-ui nook-hotspot group absolute block -translate-x-1/2 -translate-y-1/2 p-3 outline-none")}
              style={{ left: x, top: y, animationDelay: `${-i * 0.8}s` }}
            >
              <span className="block size-[22px] rounded-full border-2 border-white/90 shadow-[0_0_10px_rgba(255,255,255,.6)] transition-transform duration-150 group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-white" />
              <span className="pointer-events-none absolute left-[46px] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-1 text-[12.5px] font-semibold text-white opacity-0 backdrop-blur-[10px] transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:hidden">
                {h.label}
              </span>
            </Button>
          );
        })}
    </div>
  );
}
