"use client";

import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useTimer } from "@/features/timer/store";
import { createPipPainter } from "./pip-draw";
import { timer } from "@/features/rooms/timer";
import { tr } from "@/i18n/translator";

interface DocPipApi {
  requestWindow(o?: { width?: number; height?: number }): Promise<Window>;
  window: Window | null;
}
const docPip = (): DocPipApi | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { documentPictureInPicture?: DocPipApi }).documentPictureInPicture);

const canVideoPip = () =>
  typeof document !== "undefined" &&
  typeof HTMLCanvasElement !== "undefined" &&
  "captureStream" in HTMLCanvasElement.prototype &&
  "requestPictureInPicture" in HTMLVideoElement.prototype &&
  (document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled !== false;

/* ---------- Document PiP (Chrome): the drawn picture fills a small window, with two controls over it ---------- */
const DOC_CSS = `
  html, body { margin: 0; height: 100%; background: #07080c; overflow: hidden; font-family: system-ui, -apple-system, sans-serif; }
  canvas { display: block; width: 100vw; height: 100vh; }
  .bar { position: fixed; right: 10px; bottom: 16px; display: flex; gap: 6px; opacity: 0; transition: opacity .2s; }
  body:hover .bar, .bar:focus-within { opacity: 1; }
  .bar button { all: unset; cursor: pointer; padding: 5px 12px; border-radius: 999px; font-size: 12px; color: #fff;
    background: rgba(20,22,30,.55); border: 1px solid rgba(255,255,255,.18); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
  .bar button:hover { background: rgba(40,44,58,.7); }
  .bar button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
`;

function PipControls() {
  const status = useTimer((s) => s.status);
  const t = tr("room");
  return createElement(
    "div",
    { className: "bar" },
    createElement("button", { type: "button", onClick: () => timer.toggle() }, status === "running" ? t("hero.pause") : t("hero.start")),
    createElement("button", { type: "button", onClick: () => timer.skip() }, t("pip.skip")),
  );
}

/**
 * Paint every `ms` from a worker's clock: PiP is watched while the room's tab is in the background, where the page's
 * own timers are slowed (to once a second, or once a minute after a while) and the floating clock would stall.
 */
function every(ms: number, fn: () => void): () => void {
  try {
    const src = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: "text/javascript" }));
    const w = new Worker(src);
    URL.revokeObjectURL(src);
    w.onmessage = fn;
    return () => w.terminate();
  } catch {
    const id = window.setInterval(fn, ms);
    return () => window.clearInterval(id);
  }
}

export function usePip(): { supported: boolean; open: boolean; toggle: () => void } {
  // the room only renders in the browser, so this can be read up front
  const [supported] = useState(() => typeof window !== "undefined" && (!!docPip() || canVideoPip()));
  const [open, setOpen] = useState(false);
  const cleanup = useRef<(() => void) | null>(null);
  const busy = useRef(false);

  // gone while a window was still opening: the opener sees this after its await and closes what it made
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cleanup.current?.();
    };
  }, []);

  const openDoc = useCallback(async (api: DocPipApi) => {
    const win = await api.requestWindow({ width: 320, height: 180 });
    if (!alive.current) return win.close();
    const doc = win.document;
    const style = doc.createElement("style");
    style.textContent = DOC_CSS;
    doc.head.appendChild(style);
    const canvas = doc.createElement("canvas");
    doc.body.appendChild(canvas);
    const host = doc.createElement("div");
    doc.body.appendChild(host);
    const root: Root = createRoot(host);
    root.render(createElement(PipControls));
    const size = () => {
      const dpr = win.devicePixelRatio || 1;
      canvas.width = Math.round(win.innerWidth * dpr);
      canvas.height = Math.round(win.innerHeight * dpr);
    };
    size();
    const paint = createPipPainter(canvas);
    paint();
    const stop = every(250, paint);
    win.addEventListener("resize", () => (size(), paint()));
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      stop();
      cleanup.current = null;
      setTimeout(() => root.unmount(), 0);
      setOpen(false);
    };
    win.addEventListener("pagehide", finish, { once: true });
    cleanup.current = () => {
      finish();
      win.close();
    };
    setOpen(true);
  }, []);

  // Safari (iPhone, iPad, Mac) floats only a <video>: stream the drawn picture into one. Its own play / pause
  // button is the timer's — the video plays while the timer runs and pauses with it, either way round.
  const openVideo = useCallback(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 540;
    const paint = createPipPainter(canvas);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0";
    document.body.appendChild(video);
    paint();
    const stop = every(250, paint);
    video.srcObject = canvas.captureStream(4);
    let syncing = false; // our own play() / pause() calls, not the person's
    const follow = () => {
      const running = useTimer.getState().status === "running";
      if (running === !video.paused) return;
      syncing = true;
      (running ? video.play() : Promise.resolve(video.pause())).catch(() => {}).finally(() => setTimeout(() => (syncing = false), 0));
    };
    const onPlay = () => !syncing && useTimer.getState().status !== "running" && timer.start();
    // closing the window may pause the video first: only a pause while it is still floating is the person's
    const onPause = () => {
      if (syncing) return;
      setTimeout(() => {
        if (!done && document.pictureInPictureElement === video && video.paused && useTimer.getState().status === "running") timer.pause();
      }, 50);
    };
    const unsub = useTimer.subscribe((st, prev) => st.status !== prev.status && follow());
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      stop();
      unsub();
      video.removeEventListener("leavepictureinpicture", finish);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      video.remove();
      cleanup.current = null;
      setOpen(false);
    };
    video.addEventListener("leavepictureinpicture", finish);
    try {
      syncing = true;
      await video.play(); // PiP needs a playing video; it is paused below if the timer is not running
      await video.requestPictureInPicture();
      syncing = false;
      if (!alive.current) {
        void document.exitPictureInPicture().catch(() => {});
        return finish();
      }
      follow();
    } catch (e) {
      finish();
      throw e;
    }
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    cleanup.current = () => {
      if (document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => {});
      finish();
    };
    setOpen(true);
  }, []);

  const toggle = useCallback(() => {
    if (busy.current) return;
    if (cleanup.current) return cleanup.current();
    busy.current = true;
    const api = docPip();
    (api ? openDoc(api) : canVideoPip() ? openVideo() : Promise.resolve())
      .catch(() => {})
      .finally(() => {
        busy.current = false;
      });
  }, [openDoc, openVideo]);

  return { supported, open, toggle };
}
