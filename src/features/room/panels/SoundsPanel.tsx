"use client";

import { useState } from "react";
import { Link2, Moon, Volume2, VolumeX } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, IconButton, Slider, cn, toast } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import type { SoundId } from "@/engines/bridge/types";
import { applyPreset, setSound } from "@/features/mixer/actions";
import { BUILTIN_PRESETS, SOUND_META, shareUrl } from "@/features/mixer/sounds";
import { useSleepTimer } from "@/features/mixer/sleep";
import { useNow } from "@/lib/useNow";
import type { Mix } from "@/engines/bridge/types";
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
        title="音景"
        tabs={{
          options: [
            { value: "sounds", label: "聲音" },
            { value: "presets", label: "組合" },
          ],
          value: tab,
          onChange: setTab,
        }}
        action={
          <div className="flex items-center gap-0.5">
            <IconButton label="複製這組聲音的分享連結" icon={<Link2 className="size-4" />} onClick={() => void copyShare(mix)} disabled={active.length === 0} />
            <SleepMenu />
            <IconButton
              label={soundOn ? "全部靜音" : "打開聲音"}
              icon={soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              onClick={() => setSound(!soundOn)}
            />
          </div>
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
                  // same columns as 總音量 below (name · slider · number), so the sliders line up
                  <li key={id} className="grid grid-cols-[5rem_1fr_2rem] items-center gap-3 text-xs text-muted-foreground">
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
                    <span className="text-right tabular-nums">{Math.round(level * 100)}</span>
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
                  .join("、")}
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

async function copyShare(mix: Mix) {
  const url = shareUrl(mix);
  try {
    await navigator.clipboard.writeText(url);
    toast.success("已複製分享連結", "朋友打開就會聽到同一組聲音。");
  } catch {
    toast.info("請手動複製這個連結", url);
  }
}

const SLEEP_OPTIONS = [15, 30, 45, 60, 90];

/** Sleep timer: the sounds fade out after N minutes. */
function SleepMenu() {
  const endsAt = useSleepTimer((s) => s.endsAt);
  const now = useNow(30_000);
  const left = endsAt ? Math.max(1, Math.round((endsAt - now) / 60_000)) : 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={endsAt ? `${left} 分鐘後停止` : "睡眠計時"} icon={<Moon className="size-4" />} pressed={!!endsAt} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>{endsAt ? `還有 ${left} 分鐘` : "多久後停止聲音"}</DropdownMenuLabel>
        {SLEEP_OPTIONS.map((m) => (
          <DropdownMenuItem key={m} onSelect={() => useSleepTimer.getState().start(m)}>
            {m} 分鐘
          </DropdownMenuItem>
        ))}
        {endsAt && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => useSleepTimer.getState().cancel()}>取消計時</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
