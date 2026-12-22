"use client";

import { useEffect } from "react";
import { toast } from "@yuhuanowo/yunui";
import { useTranslations } from "next-intl";
import { useBridge } from "@/engines/bridge/store";
import { clientId, useRoomLive } from "@/features/rooms/store";
import { isCustomScene } from "@/lib/scenes/types";
import { setSceneAccount } from "@/lib/scenes/blobs";
import { useScenes } from "@/lib/scenes/store";
import { useSessionUser } from "@/lib/auth/session-client";

/**
 * Mounted once with the room. Reads the device's scenes, and while someone is signed in keeps
 * them level with the account: at sign-in, when the tab comes back, when the network returns.
 */
export function useSceneSync() {
  useHostNote();
  const userId = useSessionUser((s) => s.user?.id ?? null);

  useEffect(() => {
    void useScenes.getState().load();
    // another tab may have added or removed one
    const reload = () => document.visibilityState === "visible" && void useScenes.getState().load();
    document.addEventListener("visibilitychange", reload);
    return () => document.removeEventListener("visibilitychange", reload);
  }, []);

  useEffect(() => {
    setSceneAccount(!!userId);
    if (!userId) return;
    let last = Date.now();
    const round = () => {
      last = Date.now();
      void useScenes.getState().sync();
    };
    const again = () => document.visibilityState === "visible" && Date.now() - last > 20_000 && round();
    round();
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", round);
    const timer = window.setInterval(again, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", round);
      window.clearInterval(timer);
    };
  }, [userId]);
}

/** A study room's host picks the scene for everyone, but a person's own picture can't be seen by others: say so once. */
function useHostNote() {
  const tt = useTranslations("room.panels.scenes.mine");
  const own = useBridge((s) => isCustomScene(s.sceneId));
  const hosting = useRoomLive((s) => !!s.room && s.room.hostId === clientId());
  useEffect(() => {
    if (own && hosting) toast.info(tt("hostQuiet"));
  }, [own, hosting, tt]);
}
