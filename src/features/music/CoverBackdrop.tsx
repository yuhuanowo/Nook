"use client";

import { useEffect, useState } from "react";

/**
 * The player card's own backdrop: the playing cover, blurred and faded behind
 * the card's controls (Apple Music / Spotify's "now playing" look). Covers
 * cross-fade when the track changes. Put it first inside a `relative
 * overflow-hidden` card; the content after it sits above.
 */
let seq = 0;

export function CardCover({ src }: { src: string | null | undefined }) {
  const [layers, setLayers] = useState<{ url: string; key: number }[]>([]);
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () =>
      setLayers((l) => (l[l.length - 1]?.url === src ? l : [...l.slice(-1), { url: src, key: ++seq }]));
    img.src = src;
  }, [src]);
  return (
    <div className="nook-cardcover pointer-events-none absolute inset-0 -z-0 overflow-hidden" aria-hidden>
      {layers.map((l, i) => (
        <div
          key={l.key}
          className="nook-cardcover-layer absolute -inset-8 bg-cover bg-center"
          data-shown={!!src && l.url === src && i === layers.length - 1}
          style={{ backgroundImage: `url("${l.url}")` }}
          onTransitionEnd={() => i < layers.length - 1 && setLayers((x) => x.filter((y) => y.key !== l.key))}
        />
      ))}
    </div>
  );
}
