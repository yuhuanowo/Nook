"use client";

import { useEffect } from "react";
import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";
import type { SoundId } from "@/engines/bridge/types";
import { decodeMix } from "./sounds";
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
    const mt = tr("mixer");
    const names = Object.keys(mix)
      .map((id) => mt(`sounds.${id as SoundId}`))
      .join(mt("joiner"));
    applyMix(mix, mt("shared"));
    toast.info(mt("applied"), names);
  }, []);
}
