"use client";

import { useEffect } from "react";
import { toast } from "@yuhuanowo/yunui";
import { decodeMix, SOUND_META } from "./sounds";
import { applyMix } from "./actions";

/** Parse `?mix=` on load; apply directly, then clean the URL. */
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
    applyMix(mix, "分享的混音");
    toast.info("已套用分享的混音", names);
  }, []);
}
