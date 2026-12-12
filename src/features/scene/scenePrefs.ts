"use client";

import { useEffect } from "react";
import { useBridge } from "@/engines/bridge/store";
import { allSceneIds } from "@/engines/scene/sprite/scenes";
import { useRoomPrefs } from "@/features/room/store";

/** Any other scene than the one showing (pixel scenes, generated backdrops, 極簡). */
export function shuffleScene() {
  const cur = useBridge.getState().sceneId;
  const pool = allSceneIds().filter((id) => id !== cur);
  useBridge.getState().setScene(pool[Math.floor(Math.random() * pool.length)]);
}

let shuffledThisVisit = false;

/**
 * Mount once in the room:
 * - 每次打開換一個: a new scene when the room opens (once per visit, not on every remount);
 * - 每頁各自的場景: each page remembers the scene it last had and brings it back when you
 *   switch to it; picking a scene changes only the page you're on.
 */
export function useScenePrefs() {
  useEffect(() => {
    if (!shuffledThisVisit && useBridge.getState().sceneShuffle) shuffleScene();
    shuffledThisVisit = true;
  }, []);

  useEffect(() => {
    // the page changed: show that page's scene
    const offMode = useRoomPrefs.subscribe((s, prev) => {
      if (s.mode === prev.mode) return;
      const b = useBridge.getState();
      if (!b.scenePerPage) return;
      const want = b.pageScenes[s.mode];
      if (want && want !== b.sceneId) b.setScene(want);
    });
    // a scene was picked: remember it for this page
    const offScene = useBridge.subscribe((s, prev) => {
      if (!s.scenePerPage || (s.sceneId === prev.sceneId && s.scenePerPage === prev.scenePerPage)) return;
      const mode = useRoomPrefs.getState().mode;
      if (s.pageScenes[mode] !== s.sceneId) s.setScenePrefs({ pageScenes: { ...s.pageScenes, [mode]: s.sceneId } });
    });
    return () => {
      offMode();
      offScene();
    };
  }, []);
}
