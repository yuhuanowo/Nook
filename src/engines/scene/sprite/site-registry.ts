import type { SpriteScene } from "./types";

/*
 * The scenes that came from a pack (see docs/scene-packs.md), as the room knows them right now. Plain module,
 * no network: site.ts fills it (from the last answer kept on this device first, then from the server), the engine
 * and the panels read it. Empty on a site with no packs, which is how the app has to work anyway.
 */
let list: SpriteScene[] = [];
const listeners = new Set<() => void>();

export const getSiteScenes = () => list;

export function setSiteScenes(next: SpriteScene[]) {
  list = next;
  listeners.forEach((f) => f());
}

export function subscribeSiteScenes(on: () => void) {
  listeners.add(on);
  return () => void listeners.delete(on);
}
