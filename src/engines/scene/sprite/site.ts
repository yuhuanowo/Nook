"use client";

import { useEffect } from "react";
import { readCache, refreshCache } from "@/lib/cache";
import { toSprite } from "@/lib/scene-packs/convert";
import type { SiteSceneWire } from "@/lib/scene-packs/schema";
import { getSiteScenes, setSiteScenes } from "./site-registry";
import type { SpriteScene } from "./types";

/** "site." keys survive sign-out: the same list for anyone */
const KEY = "site.scenes";

/** keep the object a scene already had when nothing in it changed, so a refresh doesn't restart the picture */
function adopt(wire: SiteSceneWire[]) {
  const before = new Map(getSiteScenes().map((s) => [s.id, s]));
  const next: SpriteScene[] = wire.map((w) => {
    const s = toSprite(w);
    const old = before.get(s.id);
    return old && JSON.stringify(old) === JSON.stringify(s) ? old : s;
  });
  const same = next.length === before.size && next.every((s, i) => getSiteScenes()[i] === s);
  if (!same) setSiteScenes(next);
}

// the last list this device saw is there before the first frame: a chosen site scene doesn't flash the default
if (typeof window !== "undefined") {
  const known = readCache<SiteSceneWire[]>(KEY);
  if (known) adopt(known);
}

/** Start from the last list this device saw (so a chosen site scene is there at first paint), then ask the server. */
export function loadSiteScenes(): Promise<void> {
  return refreshCache<SiteSceneWire[]>(
    KEY,
    async () => {
      const r = await fetch("/api/site-scenes");
      if (!r.ok) return undefined;
      return ((await r.json()) as { scenes: SiteSceneWire[] }).scenes;
    },
    0,
    true,
  ).then(() => {
    const now = readCache<SiteSceneWire[]>(KEY);
    if (now) adopt(now);
  });
}

/** Mounted once with the room. Never blocks the first paint. */
export function useSiteScenesLoad() {
  useEffect(() => {
    void loadSiteScenes();
  }, []);
}
