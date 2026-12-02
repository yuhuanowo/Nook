"use client";

import { useEffect, useRef, useState } from "react";
import { deriveSceneParams } from "@/engines/bridge/derive";
import { bridgeEvents, useBridge } from "@/engines/bridge/store";
import type { PresenceLight } from "@/engines/bridge/types";
import { toFrameInput } from "@/engines/scene/frame";
import { createLoop, type SceneMsg, type SceneReply } from "@/engines/scene/loop";
import type { FrameInput } from "@/engines/scene/renderer";

type Q = FrameInput["quality"];

/** Clickable spots on the rain-window scene (percent of viewport). */
const HOTSPOTS = [
  { id: "lamp", label: "開關檯燈", x: 14, y: 80, action: () => useBridge.getState().toggleLamp() },
  { id: "window", label: "開關窗戶（聲音變悶／變清楚）", x: 74, y: 30, action: () => useBridge.getState().toggleWindow() },
] as const;

export function SceneCanvas({ presence = [], className = "" }: { presence?: PresenceLight[]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const lampOn = useBridge((s) => s.lampOn);
  const windowOpen = useBridge((s) => s.windowOpen);
  const presenceRef = useRef(presence);
  useEffect(() => {
    presenceRef.current = presence;
  }, [presence]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let send: (m: SceneMsg, transfer?: Transferable[]) => void;
    let worker: Worker | null = null;
    let autoQ: Q = matchMedia("(max-width: 640px)").matches ? "low" : "medium";
    let lowStreak = 0;

    const onReply = (r: SceneReply) => {
      if (r.type === "error") setFailed(r.message);
      if (r.type === "fps" && useBridge.getState().quality === "auto") {
        // adapt quality to keep things smooth (and cool on laptops)
        if (r.fps < 40) lowStreak++;
        else lowStreak = 0;
        if (lowStreak >= 2) {
          autoQ = autoQ === "high" ? "medium" : "low";
          lowStreak = 0;
        }
      }
    };

    const rect = () => ({ width: canvas.clientWidth, height: canvas.clientHeight, dpr: window.devicePixelRatio || 1 });

    if ("transferControlToOffscreen" in canvas && typeof Worker !== "undefined") {
      worker = new Worker(new URL("../../engines/scene/scene.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<SceneReply>) => onReply(e.data);
      worker.onerror = (e) => setFailed(e.message || "worker error");
      send = (m, t) => worker!.postMessage(m, t ?? []);
      const off = canvas.transferControlToOffscreen();
      send({ type: "init", canvas: off, ...rect() }, [off]);
    } else {
      const handle = createLoop(onReply, (cb) => requestAnimationFrame(cb), (id) => cancelAnimationFrame(id));
      send = (m) => handle(m);
      send({ type: "init", canvas, ...rect() });
    }

    const pointer = { x: 0.5, y: 0.5 };
    const onPointer = (e: PointerEvent) => {
      pointer.x = e.clientX / window.innerWidth;
      pointer.y = e.clientY / window.innerHeight;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pushFrame = () => {
      const s = useBridge.getState();
      const quality: Q = s.quality === "auto" ? autoQ : s.quality;
      const params = deriveSceneParams(s, {
        pointer: reduced ? { x: 0.5, y: 0.5 } : pointer,
        presence: presenceRef.current,
        quality,
      });
      send({ type: "frame", input: toFrameInput(params) });
    };
    pushFrame();
    const frameTimer = window.setInterval(pushFrame, 120);
    const unsub = useBridge.subscribe(pushFrame);

    const ro = new ResizeObserver(() => send({ type: "resize", ...rect() }));
    ro.observe(canvas);
    const onVis = () => send({ type: "visible", visible: document.visibilityState === "visible" });
    document.addEventListener("visibilitychange", onVis);
    const offEvents = bridgeEvents.on((e) => {
      if (e.type === "thunder") send({ type: "flash", strength: Math.min(1, 0.5 + e.strength * 0.5) });
    });

    return () => {
      window.clearInterval(frameTimer);
      unsub();
      offEvents();
      ro.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVis);
      worker?.terminate();
    };
  }, []);

  return (
    <div className={`fixed inset-0 overflow-hidden bg-[#0b0d18] ${className}`} aria-label="窗外景色，跟著現在的時間與天氣變化" role="img">
      {failed ? (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_80%,#3a2a3f,#0b0d18_70%)]" title={failed} />
      ) : (
        <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      )}
      {HOTSPOTS.map((h) => {
        const active = h.id === "lamp" ? lampOn : windowOpen;
        return (
          <button
            key={h.id}
            type="button"
            aria-label={h.label}
            aria-pressed={active}
            title={h.label}
            onClick={() => {
              h.action();
              bridgeEvents.emit({ type: "hotspot", sceneId: "rain-window", hotspotId: h.id });
            }}
            className="nook-hotspot group absolute -translate-x-1/2 -translate-y-1/2 rounded-full p-3 outline-none"
            style={{ left: `${h.x}%`, top: `${h.y}%` }}
          >
            <span className="block size-5 rounded-full border-2 border-white/85 bg-white/30 shadow-[0_0_0_4px_rgba(255,255,255,0.08)] transition group-hover:scale-110 group-hover:bg-white/60 group-focus-visible:ring-2 group-focus-visible:ring-white motion-safe:animate-[pulse_3s_ease-in-out_infinite]" />
          </button>
        );
      })}
    </div>
  );
}
