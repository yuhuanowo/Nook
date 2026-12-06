"use client";

import { useEffect, useRef } from "react";
import { getMusicBars } from "@/engines/audio/graph";
import { cn } from "@yuhuanowo/yunui";

/**
 * Level bars that move with the music actually playing (an analyser on the
 * music channel). Players whose audio we can't hear (YouTube, Spotify run in
 * their own iframes) pass `live={false}` and get a gentle stand-in motion.
 */
export function MusicBars({ count = 5, playing, live = true, className }: { count?: number; playing: boolean; live?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const bars = [...el.children] as HTMLElement[];
    if (!playing || !live) {
      bars.forEach((b) => (b.style.transform = ""));
      return;
    }
    let raf = 0;
    const tick = () => {
      const v = getMusicBars(count);
      if (v) bars.forEach((b, i) => (b.style.transform = `scaleY(${(0.12 + Math.min(1, v[i] * 1.15) * 0.88).toFixed(3)})`));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, live, count]);
  return (
    <div ref={ref} aria-hidden className={cn("nook-bars flex h-full items-end justify-center gap-[12%]", !live && playing && "is-fake", className)}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="nook-bar-i h-full flex-1 origin-bottom rounded-full bg-current" style={{ animationDelay: `${-i * 0.17}s` }} />
      ))}
    </div>
  );
}
