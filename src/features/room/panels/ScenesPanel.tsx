"use client";

import { CloudRain, CloudSun, Sun } from "lucide-react";
import { Button, SegmentedSelect, Slider, cn } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { BARE } from "../ui";

const WEATHER = [
  { value: "clear", label: "晴", icon: Sun },
  { value: "cloudy", label: "陰", icon: CloudSun },
  { value: "rain", label: "雨", icon: CloudRain },
  { value: "storm", label: "大雨", icon: CloudRain },
] as const;
type Weather = (typeof WEATHER)[number]["value"];

const PRESET: Record<Weather, { precip: { kind: "none" | "rain"; intensity: number }; cloud: number }> = {
  clear: { precip: { kind: "none", intensity: 0 }, cloud: 0.15 },
  cloudy: { precip: { kind: "none", intensity: 0 }, cloud: 0.8 },
  rain: { precip: { kind: "rain", intensity: 0.5 }, cloud: 0.85 },
  storm: { precip: { kind: "rain", intensity: 0.95 }, cloud: 1 },
};

const hourLabel = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:00`;

/** Pick a place, then decide whether it follows the real sky or a fixed one (lofi.co's scene menu + weather lock). */
export function ScenesPanel() {
  const sceneId = useBridge((s) => s.sceneId);
  const syncMode = useBridge((s) => s.syncMode);
  const locked = useBridge((s) => s.locked);
  const weather = useBridge((s) => s.weather);
  const b = useBridge.getState();

  const current: Weather =
    locked.precip.kind === "rain" ? (locked.precip.intensity > 0.75 ? "storm" : "rain") : locked.cloud > 0.5 ? "cloudy" : "clear";

  return (
    <div>
      <div className="mb-3.5 flex items-baseline justify-between">
        <h2 className="text-lg font-bold tracking-tight">場景</h2>
        <span className="text-[13px] text-white/50">{SPRITE_SCENES.length} 個地方</span>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {SPRITE_SCENES.map((sc) => {
          const on = sc.id === sceneId;
          return (
            <Button
              key={sc.id}
              variant="ghost"
              aria-pressed={on}
              onClick={() => b.setScene(sc.id)}
              className={cn(BARE, "nook-card block border border-white/[.08] bg-white/[.03] text-left", on && "is-on")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sc.thumb} alt="" className="aspect-video w-full object-cover [image-rendering:pixelated]" />
              <span className="block px-2.5 py-2 text-[13px] font-semibold">{sc.name}</span>
            </Button>
          );
        })}
      </div>

      <div className="mt-5 mb-2.5 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white/80">天氣與時間</h3>
        <SegmentedSelect
          options={[
            { value: "live", label: "跟著真實" },
            { value: "locked", label: "自己選" },
          ]}
          value={syncMode}
          onChange={(v) => b.setSyncMode(v as "live" | "locked")}
        />
      </div>

      {syncMode === "live" ? (
        <p className="text-[13px] leading-relaxed text-white/55">
          {weather
            ? `${weather.locationName ?? "你那裡"}現在 ${Math.round(weather.tempC)}°C${weather.precip.kind === "rain" ? "，正在下雨" : ""}。窗外會跟著變。`
            : "正在取得你那裡的天氣，窗外會跟著真實的天色和雨變化。"}
        </p>
      ) : (
        <div className="space-y-3.5">
          <SegmentedSelect
            options={WEATHER.map((w) => ({ value: w.value, label: w.label, icon: w.icon }))}
            value={current}
            onChange={(v) => b.setLocked(PRESET[v as Weather])}
            className="w-full"
          />
          <div className="grid grid-cols-[auto_1fr_3rem] items-center gap-3 text-sm text-white/70">
            <span>時間</span>
            <Slider label="場景時間" value={[locked.hour]} min={0} max={23} step={1} onValueChange={([h]) => b.setLocked({ hour: h })} />
            <span className="text-right tabular-nums">{hourLabel(locked.hour)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
