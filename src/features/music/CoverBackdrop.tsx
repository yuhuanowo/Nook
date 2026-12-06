"use client";

import { useEffect, useState } from "react";
import { useMusic } from "@/engines/music";
import { useRoomPrefs } from "@/features/room/store";
import { useSpotify } from "./SpotifyFloat";
import { useSpotifySdk } from "./spotify-sdk";

/** The cover of whatever is playing right now, from any source (or null). */
function useNowPlayingCover() {
  const source = useMusic((s) => s.source);
  const playing = useMusic((s) => s.playing);
  const art = useMusic((s) => s.track?.artwork ?? null);
  const sdkCover = useSpotifySdk((s) => (s.startedKey && !s.paused ? s.cover : null));
  const embedCover = useSpotify((s) => (!s.paused ? s.cover : null));
  if (source === "spotify") return sdkCover ?? embedCover;
  return playing ? art : null;
}

/**
 * 封面當背景: while music plays, its cover spreads across the room, blurred
 * and faint, over the scene — like light from a record sleeve. Covers
 * cross-fade when the track changes and fade out when it stops.
 */
export function CoverBackdrop() {
  const on = useRoomPrefs((s) => s.coverBackdrop);
  const cover = useNowPlayingCover();
  // two layers: the old cover stays until the new one has loaded, then they cross-fade
  const [layers, setLayers] = useState<{ url: string; key: number }[]>([]);
  useEffect(() => {
    if (!on || !cover) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => setLayers((l) => [...l.filter((x) => x.url).slice(-1), { url: cover, key: Date.now() }]);
    img.src = cover;
  }, [cover, on]);
  if (!on) return null;
  return (
    <div className="nook-cover pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {layers.map((l, i) => (
        <div
          key={l.key}
          className="nook-cover-layer absolute -inset-[10%] bg-cover bg-center"
          data-shown={!!cover && l.url === cover && i === layers.length - 1}
          style={l.url ? { backgroundImage: `url("${l.url}")` } : undefined}
          onTransitionEnd={() => i < layers.length - 1 && setLayers((x) => x.filter((y) => y.key !== l.key))}
        />
      ))}
    </div>
  );
}
