"use client";

import { useState } from "react";
import { Link2, Moon, Volume2, VolumeX } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, IconButton, Slider, toast } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import type { SoundId } from "@/engines/bridge/types";
import { applyPreset, setSound } from "@/features/mixer/actions";
import { BUILTIN_PRESETS, SOUND_META, presetName, shareUrl, soundName } from "@/features/mixer/sounds";
import { useSleepTimer } from "@/features/mixer/sleep";
import { useNow } from "@/lib/useNow";
import type { Mix } from "@/engines/bridge/types";
import { PanelHeader } from "./PanelHeader";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";

const ORDER: SoundId[] = [
  "rain",
  "thunder",
  "fire",
  "wind",
  "stream",
  "waves",
  "birds",
  "crickets",
  "cafe",
  "keyboard",
  "pages",
  "pencil",
  "clock",
  "library",
  "city",
  "train",
  "fan",
  "white",
  "pink",
  "brown",
];
const DEFAULT_LEVEL = 0.4;

/** Soundscape grid. Rain / thunder also drive the scene through the bridge. */
export function SoundsPanel() {
  const tt = useTranslations("room.panels.sounds");
  const mt = useTranslations("mixer");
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
        title={tt("title")}
        tabs={{
          options: [
            { value: "sounds", label: tt("tabSounds") },
            { value: "presets", label: tt("tabPresets") },
          ],
          value: tab,
          onChange: setTab,
        }}
        action={
          <div className="flex items-center gap-0.5">
            <IconButton label={tt("shareLink")} icon={<Link2 className="size-4" />} onClick={() => void copyShare(mix)} disabled={active.length === 0} />
            <SleepMenu />
            <IconButton label={soundOn ? tt("muteAll") : tt("unmute")} icon={soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />} onClick={() => setSound(!soundOn)} />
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
                <Button key={id} variant={on ? "primary" : "secondary"} size="sm" aria-pressed={on} onClick={() => toggle(id)} className="h-auto flex-col gap-1 px-1 py-2.5 text-xs">
                  <meta.icon className="size-[18px]" />
                  {soundName(mt, id)}
                </Button>
              );
            })}
          </div>
          {/* chosen but silent (the room starts muted until you ask for sound): say so, rather than dimming the choices */}
          {active.length > 0 && !soundOn && (
            <Button variant="ghost" size="sm" className="mt-2 w-full justify-center text-xs text-muted-foreground" onClick={() => setSound(true)}>
              <VolumeX className="size-3.5" />
              {tt("mutedHint")}
            </Button>
          )}
          {active.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2.5 border-t border-border pt-3">
              {active.map((id) => {
                const meta = SOUND_META[id];
                const level = mix[id] ?? 0;
                return (
                  // same columns as 總音量 below (name · slider · number), so the sliders line up
                  <li key={id} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <meta.icon className="size-3.5" />
                      {soundName(mt, id)}
                    </span>
                    <Slider
                      label={tt("levelLabel", { name: soundName(mt, id) })}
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
              <span className="text-sm text-foreground">{presetName(p)}</span>
              <span className="text-xs font-normal">
                {Object.keys(p.mix)
                  .map((k) => soundName(mt, k as SoundId))
                  .join(tt("joiner"))}
              </span>
            </Button>
          ))}
        </div>
      )}

      <div className="mt-3 grid grid-cols-[7rem_1fr_2rem] items-center gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
        <span>{tt("master")}</span>
        <Slider label={tt("master")} value={[Math.round(master * 100)]} max={100} onValueChange={([v]) => useBridge.getState().setMasterVolume(v / 100)} />
        <span className="text-right tabular-nums">{Math.round(master * 100)}</span>
      </div>
    </div>
  );
}

async function copyShare(mix: Mix) {
  const tt = tr("room");
  const url = shareUrl(mix);
  try {
    await navigator.clipboard.writeText(url);
    toast.success(tt("panels.sounds.copied"), tt("panels.sounds.copiedHint"));
  } catch {
    toast.info(tt("panels.sounds.copyByHand"), url);
  }
}

const SLEEP_OPTIONS = [15, 30, 45, 60, 90];

/** Sleep timer: the sounds fade out after N minutes. */
function SleepMenu() {
  const tt = useTranslations("room.panels.sounds");
  const endsAt = useSleepTimer((s) => s.endsAt);
  const now = useNow(30_000);
  const left = endsAt ? Math.max(1, Math.round((endsAt - now) / 60_000)) : 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={endsAt ? tt("sleepEndsIn", { n: left }) : tt("sleep")} icon={<Moon className="size-4" />} pressed={!!endsAt} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>{endsAt ? tt("sleepLeft", { n: left }) : tt("sleepAsk")}</DropdownMenuLabel>
        {SLEEP_OPTIONS.map((m) => (
          <DropdownMenuItem key={m} onSelect={() => useSleepTimer.getState().start(m)}>
            {tt("minutes", { n: m })}
          </DropdownMenuItem>
        ))}
        {endsAt && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => useSleepTimer.getState().cancel()}>{tt("cancelTimer")}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
