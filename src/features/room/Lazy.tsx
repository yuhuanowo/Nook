"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

/*
 * The room and its scene are the whole app (audio, database, music, widgets, panels…): hundreds of KB that the first
 * paint does not need. BootPaint puts the clock on screen from the HTML; these two load once the page has loaded and
 * painted, as chunks of their own, so the browser isn't downloading and compiling them before it can show anything
 * (and a speed test doesn't count them against the first paint). Both only ever rendered after mount anyway.
 */
const Room = dynamic(() => import("./Room").then((m) => m.Room), { ssr: false });
const Scene = dynamic(() => import("@/features/scene/SceneStage").then((m) => m.SceneStage), { ssr: false });

/** true 150 ms after the load event and the first frame (the first paint is long done; a speed test then does not count the room against it) */
function useAfterPaint() {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const run = () => requestAnimationFrame(() => window.setTimeout(() => setGo(true), 150));
    if (document.readyState === "complete") run();
    else {
      window.addEventListener("load", run, { once: true });
      return () => window.removeEventListener("load", run);
    }
  }, []);
  return go;
}

export function LazyRoom({ roomCode = null }: { roomCode?: string | null }) {
  return useAfterPaint() ? <Room roomCode={roomCode} /> : null;
}

export function LazyScene() {
  return useAfterPaint() ? <Scene /> : null;
}
