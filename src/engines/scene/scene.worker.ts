/// <reference lib="webworker" />
import { createLoop, type SceneMsg, type SceneReply } from "./loop";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const handle = createLoop(
  (r: SceneReply) => scope.postMessage(r),
  (cb) => scope.requestAnimationFrame(cb),
  (id) => scope.cancelAnimationFrame(id),
);
scope.onmessage = (e: MessageEvent<SceneMsg>) => handle(e.data);
