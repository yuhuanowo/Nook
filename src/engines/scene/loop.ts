import { smoothFrame } from "./frame";
import { SceneRenderer, type FrameInput } from "./renderer";

/** Messages from the main thread to the render loop (worker or in-thread). */
export type SceneMsg =
  | { type: "init"; canvas: OffscreenCanvas | HTMLCanvasElement; width: number; height: number; dpr: number }
  | { type: "resize"; width: number; height: number; dpr: number }
  | { type: "frame"; input: FrameInput }
  | { type: "flash"; strength: number }
  | { type: "visible"; visible: boolean };

export type SceneReply = { type: "ready" } | { type: "error"; message: string } | { type: "fps"; fps: number };

/** Render loop shared by the worker and the main-thread fallback. */
export function createLoop(post: (r: SceneReply) => void, raf: (cb: (t: number) => void) => number, caf: (id: number) => void) {
  let renderer: SceneRenderer | null = null;
  let target: FrameInput | null = null;
  let cur: FrameInput | null = null;
  let flash = 0;
  let last = 0;
  let id = 0;
  let visible = true;
  let size = { width: 1, height: 1, dpr: 1 };
  let frames = 0;
  let fpsT = 0;

  const tick = (now: number) => {
    id = raf(tick);
    if (!renderer || !target || !visible) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    cur = smoothFrame(cur, target, dt);
    flash *= Math.exp(-dt * 5);
    // lightning double-flicker
    const f = flash > 0.02 ? flash * (0.6 + 0.4 * Math.sin(now * 0.05)) : 0;
    renderer.render(now / 1000, cur, f);
    frames++;
    if (now - fpsT > 2000) {
      post({ type: "fps", fps: (frames * 1000) / (now - fpsT) });
      frames = 0;
      fpsT = now;
    }
  };

  return (m: SceneMsg) => {
    try {
      switch (m.type) {
        case "init":
          size = { width: m.width, height: m.height, dpr: m.dpr };
          renderer = new SceneRenderer(m.canvas);
          renderer.resize(m.width, m.height, m.dpr);
          id = raf(tick);
          post({ type: "ready" });
          break;
        case "resize":
          size = { width: m.width, height: m.height, dpr: m.dpr };
          renderer?.resize(m.width, m.height, m.dpr);
          break;
        case "frame":
          target = m.input;
          if (renderer && m.input.quality !== renderer.quality) renderer.setQuality(m.input.quality, size.width, size.height, size.dpr);
          break;
        case "flash":
          flash = Math.max(flash, m.strength);
          break;
        case "visible":
          visible = m.visible;
          last = 0;
          if (!visible) caf(id), (id = raf(tick));
          break;
      }
    } catch (e) {
      post({ type: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };
}
