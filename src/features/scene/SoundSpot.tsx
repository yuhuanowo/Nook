"use client";

import { useMountedTranslations } from "@/engines/scene/text-hooks";
import { IconButton, Popover, PopoverContent, PopoverTrigger, Slider, Switch } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import type { SoundId } from "@/engines/bridge/types";
import { setSound } from "@/features/mixer/actions";
import { SOUND_META } from "@/features/mixer/sounds";
import { cn } from "@yuhuanowo/yunui";

const ON = 0.005;

/**
 * lofi.co's way of mixing: the rain is on the window, the river is in the
 * river. Each sound source in the art is a spot; press it for a small card
 * with its name, a switch and its own volume. Spots that are playing glow.
 */
export function SoundSpot({ sound, label, x, y, icon }: { sound: SoundId; label: string; x: number; y: number; icon: React.ReactNode }) {
  const tt = useMountedTranslations("scene");
  const mt = useMountedTranslations("mixer");
  const level = useBridge((s) => s.mix[sound] ?? 0);
  const soundOn = useBridge((s) => s.soundOn);
  const playing = level > ON && soundOn;
  const meta = SOUND_META[sound];
  const set = (v: number) => {
    const b = useBridge.getState();
    if (v <= ON) {
      b.setMix(Object.fromEntries(Object.entries(b.mix).filter(([k]) => k !== sound)));
      return;
    }
    b.setVolume(sound, v);
    if (!b.soundOn) setSound(true);
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton
          data-nook-ui
          label={label}
          icon={icon}
          data-playing={playing}
          className={cn("nook-ui nook-enter nook-spot absolute -translate-x-1/2 -translate-y-1/2 rounded-md p-2 hover:bg-transparent [animation-delay:900ms] [&:hover_.nook-sparkle]:opacity-100")}
          style={{ left: Math.round(x), top: Math.round(y) }}
        />
      </PopoverTrigger>
      <PopoverContent side="top" sideOffset={6} className="w-60 p-3" onOpenAutoFocus={(e) => e.preventDefault()}>
        <div className="flex items-center gap-2.5">
          <meta.icon className="size-4 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{label}</p>
            <p className="text-xs text-muted-foreground">{mt(`sounds.${sound}`)}</p>
          </div>
          <Switch label={tt("spot.toggle", { label })} checked={playing} onCheckedChange={(v) => set(v ? Math.max(level, 0.4) : 0)} />
        </div>
        <div className="mt-3 grid grid-cols-[1fr_2.25rem] items-center gap-2">
          <Slider label={tt("spot.level", { label })} value={[Math.round(level * 100)]} max={100} step={1} onValueChange={([v]) => set(v / 100)} />
          <span className="text-right text-xs text-muted-foreground tabular-nums">{Math.round(level * 100)}</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
