"use client";

import { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button, IconButton, Slider, Tabs, TabsList, TabsTrigger, cn } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import type { SoundId } from "@/engines/bridge/types";
import { applyPreset, setSound } from "@/features/mixer/actions";
import { BUILTIN_PRESETS, SOUND_META } from "@/features/mixer/sounds";
import { BARE, TEXT_TAB, TEXT_TABS_LIST } from "../ui";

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

  return (
    <div>
      <div className="mb-3.5 flex items-center justify-between">
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList className={TEXT_TABS_LIST}>
            <TabsTrigger value="sounds" className={cn(TEXT_TAB, "text-[17px]")}>
              音景
            </TabsTrigger>
            <TabsTrigger value="presets" className={cn(TEXT_TAB, "text-[17px]")}>
              組合
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <IconButton
          label={soundOn ? "全部靜音" : "打開聲音"}
          icon={soundOn ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />}
          onClick={() => setSound(!soundOn)}
        />
      </div>

      {tab === "sounds" ? (
        <div className="grid grid-cols-4 gap-2 max-sm:grid-cols-3">
          {ORDER.map((id) => {
            const meta = SOUND_META[id];
            const level = mix[id] ?? 0;
            const on = level > 0.005;
            return (
              <div key={id} className={cn("nook-tile", on && soundOn && "is-on", on && !soundOn && "is-muted")}>
                <Button variant="ghost" aria-pressed={on} onClick={() => toggle(id)} className={cn(BARE, "flex w-full flex-col items-center gap-1.5 py-1")}>
                  <meta.icon className="size-6" />
                  <span className="text-[13px]">{meta.name}</span>
                </Button>
                {on && (
                  <Slider
                    label={`${meta.name}音量`}
                    value={[Math.round(level * 100)]}
                    min={1}
                    max={100}
                    onValueChange={([v]) => useBridge.getState().setVolume(id, v / 100)}
                    className="mt-1.5 px-1"
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {BUILTIN_PRESETS.map((p) => (
            <Button key={p.id} variant="ghost" onClick={() => applyPreset(p)} className={cn(BARE, "nook-tile flex flex-col items-start rounded-[12px] border border-[var(--nook-line)] bg-white/[.04] px-3.5 py-3 text-left hover:bg-white/[.08]")}>
              <span className="text-[15px] font-semibold text-white">{p.name}</span>
              <span className="mt-1 block text-xs text-white/50">
                {Object.keys(p.mix)
                  .map((k) => SOUND_META[k as SoundId]?.name)
                  .join("・")}
              </span>
            </Button>
          ))}
        </div>
      )}

      <div className="mt-4 grid grid-cols-[auto_1fr_2.5rem] items-center gap-3 text-sm text-white/70">
        <span>總音量</span>
        <Slider
          label="總音量"
          value={[Math.round(master * 100)]}
          max={100}
          onValueChange={([v]) => useBridge.getState().setMasterVolume(v / 100)}
        />
        <span className="text-right tabular-nums">{Math.round(master * 100)}</span>
      </div>
      <p className="mt-3 text-[13px] text-white/45">雨聲越大，畫面上的雨越密；雷聲會讓窗外打雷。</p>
    </div>
  );
}
