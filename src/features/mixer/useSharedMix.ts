"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { decodeMix, SOUND_META } from "./sounds";
import { applyMix } from "./actions";

/** Parse `?mix=` on load; ask before applying (toast with confirm), then clean the URL. */
export function useSharedMix() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const raw = url.searchParams.get("mix");
    if (!raw) return;
    url.searchParams.delete("mix");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    const mix = decodeMix(raw);
    if (!mix) return;
    const names = Object.keys(mix)
      .map((id) => SOUND_META[id as keyof typeof SOUND_META].name)
      .join("、");
    toast("有人分享了一組混音", {
      description: `${names}。要套用嗎？`,
      duration: 15_000,
      action: { label: "套用", onClick: () => applyMix(mix, "分享的混音") },
      cancel: { label: "略過", onClick: () => {} },
    });
  }, []);
}
