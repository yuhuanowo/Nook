"use client";

import { useState } from "react";
import { Check, DoorClosed, DoorOpen, Link2, Plus, Volume2, VolumeX, X } from "lucide-react";
import { useBridge } from "@/engines/bridge/store";
import { SOUND_IDS, type SoundId } from "@/engines/bridge/types";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { applyPreset, copyShareLink, toggleSound } from "./actions";
import { usePresets } from "./presetsStore";
import { BUILTIN_PRESETS, SOUND_META } from "./sounds";

const one = (v: number | readonly number[]) => (Array.isArray(v) ? v[0] : (v as number));

export function MixerWidget() {
  const soundOn = useBridge((s) => s.soundOn);
  const master = useBridge((s) => s.masterVolume);
  const mix = useBridge((s) => s.mix);
  const windowOpen = useBridge((s) => s.windowOpen);
  const follow = useBridge((s) => s.followWeatherSound);
  const { setVolume, setMasterVolume, toggleWindow, setFollowWeatherSound } = useBridge.getState();
  const custom = usePresets((s) => s.custom);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  const presets = [...BUILTIN_PRESETS, ...custom];
  const saveCustom = () => {
    const n = name.trim();
    if (!n) return;
    usePresets.getState().save(n, mix);
    setName("");
    setNaming(false);
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      {/* master */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={soundOn}
          aria-label={soundOn ? "關閉環境音" : "開啟環境音"}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-3 font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none",
            soundOn ? "bg-[#ffc27a] text-black hover:bg-[#ffd09a]" : "bg-white/10 text-white/80 hover:bg-white/15",
          )}
        >
          {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          {soundOn ? "聲音開" : "聲音關"}
        </button>
        <Slider
          aria-label="總音量"
          className="h-10 flex-1 py-4"
          min={0}
          max={100}
          value={[Math.round(master * 100)]}
          onValueChange={(v) => setMasterVolume(one(v) / 100)}
        />
        <span className="w-9 text-right text-xs text-white/60 tabular-nums">{Math.round(master * 100)}</span>
      </div>

      {/* presets */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-white/55">
          <span>預設組合</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <span key={p.id} className="group relative inline-flex">
              <button
                type="button"
                onClick={() => applyPreset(p)}
                className="h-10 rounded-full bg-white/10 px-3.5 text-white/85 transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none"
              >
                {p.name}
              </button>
              {p.custom && (
                <button
                  type="button"
                  aria-label={`刪除預設 ${p.name}`}
                  onClick={() => usePresets.getState().remove(p.id)}
                  className="absolute -top-1 -right-1 hidden size-5 items-center justify-center rounded-full bg-black/70 text-white/80 group-focus-within:flex group-hover:flex"
                >
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
          {naming ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                saveCustom();
              }}
            >
              <input
                autoFocus
                value={name}
                maxLength={12}
                onChange={(e) => setName(e.target.value)}
                aria-label="自訂預設名稱"
                placeholder="名稱"
                className="h-10 w-24 rounded-full border border-white/20 bg-black/30 px-3 text-white outline-none focus-visible:border-[#ffc27a]"
              />
              <button
                type="submit"
                aria-label="儲存預設"
                className="inline-flex size-10 items-center justify-center rounded-full bg-[#ffc27a] text-black"
              >
                <Check className="size-4" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setNaming(true)}
              aria-label="把目前的混音存成預設"
              className="inline-flex h-10 items-center gap-1 rounded-full border border-dashed border-white/25 px-3 text-white/65 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none"
            >
              <Plus className="size-3.5" />
              儲存目前
            </button>
          )}
        </div>
      </div>

      {/* environment */}
      <div className="flex flex-col gap-1">
        <label className="flex h-10 cursor-pointer items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-white/85">
            {windowOpen ? <DoorOpen className="size-4 text-white/60" /> : <DoorClosed className="size-4 text-white/60" />}
            窗戶{windowOpen ? "開著" : "關著"}
            <span className="text-xs text-white/45">{windowOpen ? "聲音清晰" : "聲音悶悶的"}</span>
          </span>
          <Switch checked={windowOpen} onCheckedChange={toggleWindow} aria-label="窗戶開關" />
        </label>
        <label className="flex h-10 cursor-pointer items-center justify-between gap-3">
          <span className="text-white/85">
            跟著窗外天氣 <span className="text-xs text-white/45">下雨時自動加雨聲</span>
          </span>
          <Switch checked={follow} onCheckedChange={setFollowWeatherSound} aria-label="跟著窗外天氣" />
        </label>
      </div>

      {/* tracks */}
      <ul className="flex flex-col">
        {SOUND_IDS.map((id) => (
          <SoundRow key={id} id={id} value={mix[id] ?? 0} onChange={(v) => setVolume(id, v)} />
        ))}
      </ul>

      <button
        type="button"
        onClick={copyShareLink}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white/10 text-white/85 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none"
      >
        <Link2 className="size-4" />
        複製分享連結
      </button>
    </div>
  );
}

function SoundRow({ id, value, onChange }: { id: SoundId; value: number; onChange: (v: number) => void }) {
  const { name, icon: Icon } = SOUND_META[id];
  return (
    <li className="flex h-10 items-center gap-3">
      <Icon className={cn("size-4 shrink-0 transition-colors", value > 0 ? "text-[#ffc27a]" : "text-white/45")} />
      <span className="w-16 shrink-0 truncate text-white/85">{name}</span>
      <Slider
        aria-label={`${name}音量`}
        className="py-4"
        min={0}
        max={100}
        value={[Math.round(value * 100)]}
        onValueChange={(v) => onChange(one(v) / 100)}
      />
    </li>
  );
}
