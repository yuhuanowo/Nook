"use client";

import { useEffect } from "react";

import { CloudRain, CloudSun, Sun } from "lucide-react";
import { ChoiceCard, SegmentedSelect, Slider } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { MINIMAL_ID, SPRITE_SCENES, isMinimal } from "@/engines/scene/sprite/scenes";
import { MinimalThumb } from "@/features/scene/MinimalThumb";
import { LOCAL_PREFIX, localName, localSrc, useLocalScenes } from "@/engines/scene/local";
import { PanelHeader } from "./PanelHeader";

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
      <PanelHeader title="場景" />
      <div className="-mr-2 max-h-[min(56vh,520px)] overflow-y-auto pr-2">
      <LocalScenes sceneId={sceneId} />
      <div className="grid grid-cols-2 gap-2">
        <ChoiceCard
          selected={isMinimal(sceneId)}
          onClick={() => b.setScene(MINIMAL_ID)}
          media={<MinimalThumb />}
          title="極簡"
        />
        {SPRITE_SCENES.map((sc) => {
          const on = sc.id === sceneId;
          return (
            <ChoiceCard
              key={sc.id}
              selected={on}
              onClick={() => b.setScene(sc.id)}
              // eslint-disable-next-line @next/next/no-img-element
              media={<img src={sc.thumb} alt="" loading="lazy" className="aspect-video object-cover [image-rendering:pixelated]" />}
              title={sc.name}
              description={sc.credit.author}
            />
          );
        })}
      </div>
      </div>

      <div className="mt-4 mb-2.5 flex items-center justify-between gap-3 border-t border-border pt-3">
        <h3 className="text-xs text-muted-foreground">天氣與時間</h3>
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
        <p className="text-xs text-muted-foreground">
          {weather
            ? `${weather.locationName ?? "你那裡"}現在 ${Math.round(weather.tempC)}°C${weather.precip.kind === "rain" ? "，下著雨" : ""}`
            : "正在取得你那裡的天氣…"}
        </p>
      ) : (
        <div className="space-y-3.5">
          <SegmentedSelect
            options={WEATHER.map((w) => ({ value: w.value, label: w.label, icon: w.icon }))}
            value={current}
            onChange={(v) => b.setLocked(PRESET[v as Weather])}
          />
          <div className="grid grid-cols-[5rem_1fr_3rem] items-center gap-3 text-xs text-muted-foreground">
            <span>時間</span>
            <Slider label="場景時間" value={[locked.hour]} min={0} max={23} step={1} onValueChange={([h]) => b.setLocked({ hour: h })} />
            <span className="text-right tabular-nums">{hourLabel(locked.hour)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Pictures that live only on this computer (public/local-scenes). Never shown on the public site. */
export function LocalScenes({ sceneId }: { sceneId: string }) {
  const { files, load } = useLocalScenes();
  useEffect(load, [load]);
  if (files.length === 0) return null;
  return (
    <>
      <p className="mb-2 text-xs text-muted-foreground">你的圖（只在這台電腦，不會上線）</p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {files.map((f) => (
          <ChoiceCard
            key={f}
            selected={sceneId === LOCAL_PREFIX + f}
            onClick={() => useBridge.getState().setScene(LOCAL_PREFIX + f)}
            // eslint-disable-next-line @next/next/no-img-element
            media={<img src={localSrc(f)} alt="" loading="lazy" className="aspect-video object-cover [image-rendering:pixelated]" />}
            title={localName(f, files)}
          />
        ))}
      </div>
    </>
  );
}
