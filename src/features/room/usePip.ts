"use client";

import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { formatMs, useRemainingMs, useTimer } from "@/features/timer/store";
import { phaseLabel } from "@/features/room/copy";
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

/* ---------- Document PiP content ---------- */
function PipTimer() {
  const phase = useTimer((s) => s.phase);
  const status = useTimer((s) => s.status);
  const locked = useTimer((s) => !!s.roomId);
  const remaining = useRemainingMs();
  const running = status === "running";
  return createElement(
    "div",
    {
      style: {
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        background: "#0b0c12",
        color: "#fff",
        fontFamily: "system-ui, -apple-system, 'Noto Sans TC', sans-serif",
      },
    },
    createElement("div", { style: { fontSize: 13, opacity: 0.65, letterSpacing: "0.08em" } }, phaseLabel(phase)),
    createElement("div", { style: { fontSize: 52, lineHeight: 1, fontWeight: 700, fontVariantNumeric: "tabular-nums" } }, formatMs(remaining)),
    createElement(
      "button",
      {
        type: "button",
        disabled: locked,
        onClick: () => timer.toggle(),
        style: {
          marginTop: 4,
          padding: "5px 20px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.25)",
          background: "rgba(255,255,255,.08)",
          color: "#fff",
          fontSize: 13,
          cursor: locked ? "default" : "pointer",
          opacity: locked ? 0.4 : 1,
        },
      },
      running ? tr("room")("hero.pause") : tr("room")("hero.start"),
    ),
  );
}

function copyStyles(target: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join("\n");
      const el = target.createElement("style");
      el.textContent = css;
      target.head.appendChild(el);
    } catch {
      if (sheet.href) {
        const link = target.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        target.head.appendChild(link);
      }
    }
  }
}

/* ---------- canvas/video fallback ---------- */
function drawTimer(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const s = useTimer.getState();
  const left = s.status === "running" && s.endsAt ? Math.max(0, s.endsAt - Date.now()) : s.remainingMs;
  ctx.fillStyle = "#0b0c12";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,255,255,.65)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "500 26px system-ui, sans-serif";
  ctx.fillText(phaseLabel(s.phase) + (s.status === "running" ? "" : tr("room")("hero.paused")), w / 2, h * 0.22);
  ctx.fillStyle = "#fff";
  ctx.font = "700 110px system-ui, sans-serif";
  ctx.fillText(formatMs(left), w / 2, h * 0.6);
}

export function usePip(): { supported: boolean; open: boolean; toggle: () => void } {
  // the room only renders in the browser, so this can be read up front
  const [supported] = useState(() => typeof window !== "undefined" && (!!docPip() || canVideoPip()));
  const [open, setOpen] = useState(false);
  const cleanup = useRef<(() => void) | null>(null);
  const busy = useRef(false);

  useEffect(() => () => cleanup.current?.(), []);

  const openDoc = useCallback(async (api: DocPipApi) => {
    const win = await api.requestWindow({ width: 280, height: 160 });
    copyStyles(win.document);
    win.document.body.style.margin = "0";
    win.document.body.style.background = "#0b0c12";
    const host = win.document.createElement("div");
    win.document.body.appendChild(host);
    const root: Root = createRoot(host);
    root.render(createElement(PipTimer));
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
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

  const openVideo = useCallback(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0";
    document.body.appendChild(video);
    const paint = () => drawTimer(ctx, canvas.width, canvas.height);
    paint();
    const id = window.setInterval(paint, 250);
    video.srcObject = canvas.captureStream(4);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearInterval(id);
      video.removeEventListener("leavepictureinpicture", finish);
      (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      video.remove();
      cleanup.current = null;
      setOpen(false);
    };
    video.addEventListener("leavepictureinpicture", finish);
    try {
      await video.play();
      await video.requestPictureInPicture();
    } catch (e) {
      finish();
      throw e;
    }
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
