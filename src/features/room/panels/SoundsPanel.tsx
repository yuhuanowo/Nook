"use client";

import { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button, IconButton, Slider, Tabs, TabsList, TabsTrigger, cn } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import type { SoundId } from "@/engines/bridge/types";
import { applyPreset, setSound } from "@/features/mixer/actions";
import { BUILTIN_PRESETS, SOUND_META } from "@/features/mixer/sounds";
import { PanelHeader } from "./PanelHeader";

const ORDER: SoundId[] = ["rain", "thunder", "fire", "wind", "stream", "waves", "birds", "crickets", "cafe", "keyboard", "pages", "white", "pink", "brown"];
const DEFAULT_LEVEL = 0.4;

/** Soundscape grid. Rain / thunder also drive the scene through the bridge. */
export function SoundsPanel() {
  const mix = useBridge((s) => s.mix);
  const soundOn = useBridge((s) => s.soundOn);
  const master = useBridge((s) => s.masterVolume);
  const [tab, setTab] = useState<"sounds" | "presets">("sounds");

  const toggle = (id: SoundId) => {
    const b = useBridge.getState();
    const on = (b.mix[id] ?? 0) > 0.005;
    if (on) {
      const { [id]: _, ...rest } = b.mix;
      b.setMix(rest);
    } else {
      b.setVolume(id, DEFAULT_LEVEL);
      if (!b.soundOn) setSound(true);
    }
  };

  const active = ORDER.filter((id) => (mix[id] ?? 0) > 0.005);

  return (
    <div>
      <PanelHeader
        title={
          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
            <TabsList className="h-9">
              <TabsTrigger value="sounds" className="px-3 py-1 text-xs">
                聲音
              </TabsTrigger>
              <TabsTrigger value="presets" className="px-3 py-1 text-xs">
                組合
              </TabsTrigger>
            </TabsList>
          </Tabs>
        }
        action={
          <IconButton
            label={soundOn ? "全部靜音" : "打開聲音"}
            icon={soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            onClick={() => setSound(!soundOn)}
          />
        }
      />

      {tab === "sounds" ? (
        <>
          <div className="grid grid-cols-4 gap-1.5 max-sm:grid-cols-3">
            {ORDER.map((id) => {
              const meta = SOUND_META[id];
              const on = (mix[id] ?? 0) > 0.005;
              return (
                <Button
                  key={id}
                  variant={on ? "primary" : "secondary"}
                  size="sm"
                  aria-pressed={on}
                  onClick={() => toggle(id)}
                  className={cn("h-auto flex-col gap-1 px-1 py-2.5 text-xs", on && !soundOn && "opacity-60")}
                >
                  <meta.icon className="size-[18px]" />
                  {meta.name}
                </Button>
              );
            })}
          </div>
          {active.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2.5 border-t border-border pt-3">
              {active.map((id) => {
                const meta = SOUND_META[id];
                const level = mix[id] ?? 0;
                return (
                  <li key={id} className="grid grid-cols-[5rem_1fr] items-center gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <meta.icon className="size-3.5" />
                      {meta.name}
                    </span>
                    <Slider
                      label={`${meta.name}音量`}
                      value={[Math.round(level * 100)]}
                      min={1}
                      max={100}
                      onValueChange={([v]) => useBridge.getState().setVolume(id, v / 100)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <div className="-mx-1 flex flex-col">
          {BUILTIN_PRESETS.map((p) => (
            <Button key={p.id} variant="ghost" onClick={() => applyPreset(p)} className="h-auto flex-col items-start gap-0.5 px-2 py-2 text-left">
              <span className="text-sm text-foreground">{p.name}</span>
              <span className="text-xs font-normal">
                {Object.keys(p.mix)
                  .map((k) => SOUND_META[k as SoundId]?.name)
                  .join(" · ")}
              </span>
            </Button>
          ))}
        </div>
      )}

      <div className="mt-3 grid grid-cols-[5rem_1fr_2rem] items-center gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
        <span>總音量</span>
        <Slider label="總音量" value={[Math.round(master * 100)]} max={100} onValueChange={([v]) => useBridge.getState().setMasterVolume(v / 100)} />
        <span className="text-right tabular-nums">{Math.round(master * 100)}</span>
      </div>
    </div>
  );
}
