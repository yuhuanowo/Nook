"use client";

import { useSyncExternalStore } from "react";
import { getSiteScenes, subscribeSiteScenes } from "./site-registry";
import type { SpriteScene } from "./types";

const NONE: SpriteScene[] = [];

/** Re-renders when the site's scenes arrive or change. */
export function useSiteScenes(): SpriteScene[] {
  return useSyncExternalStore(subscribeSiteScenes, getSiteScenes, () => NONE);
}
