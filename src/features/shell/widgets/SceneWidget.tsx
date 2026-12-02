"use client";

import { useState } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useBridge } from "@/engines/bridge/store";
import type { LockedConditions, PrecipKind } from "@/engines/bridge/types";
import { Slider } from "@/components/ui/slider";
import { requestBrowserLocation } from "@/lib/weather/useWeatherSync";
import { OPEN_METEO_ATTRIBUTION } from "@/lib/weather/open-meteo";
import { CWA_ATTRIBUTION } from "@/lib/weather/cwa";
import { cn } from "@/lib/utils";

const one = (v: number | readonly number[]) => (Array.isArray(v) ? v[0] : (v as number));

const WEATHERS: { label: string; precip: { kind: PrecipKind; intensity: number }; cloud: number }[] = [
  { label: "晴", precip: { kind: "none", intensity: 0 }, cloud: 0.1 },
  { label: "多雲", precip: { kind: "none", intensity: 0 }, cloud: 0.7 },
  { label: "細雨", precip: { kind: "drizzle", intensity: 0.3 }, cloud: 0.75 },
  { label: "大雨", precip: { kind: "rain", intensity: 0.85 }, cloud: 0.9 },
  { label: "雷雨", precip: { kind: "storm", intensity: 1 }, cloud: 0.95 },
  { label: "雪", precip: { kind: "snow", intensity: 0.6 }, cloud: 0.8 },
];

const SCENES = [
  { id: "rain-window", name: "雨夜窗邊" },
  { id: "forest-cabin", name: "森林小屋" },
];

export const weatherLabel = (kind: PrecipKind, cloud: number) =>
  kind === "snow" ? "雪" : kind === "storm" ? "雷雨" : kind === "rain" ? "大雨" : kind === "drizzle" ? "細雨" : cloud > 0.5 ? "多雲" : "晴";

const fmtHour = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`;
const fmtOffset = (ms: number) => {
  if (!ms) return "現在";
  const m = Math.round(Math.abs(ms) / 60000);
  return `${ms < 0 ? "-" : "+"}${Math.floor(m / 60)} 小時 ${m % 60} 分`;
};

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full bg-black/25 p-1">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={cn(
            "h-10 flex-1 rounded-full px-2 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none",
            value === o.v ? "bg-[#ffc27a] font-medium text-black" : "text-white/75 hover:bg-white/10",
          )}
        >
          {o.t}
        </button>
      ))}
    </div>
  );
}

export function SceneWidget() {
  const sceneId = useBridge((s) => s.sceneId);
  const style = useBridge((s) => s.style);
  const syncMode = useBridge((s) => s.syncMode);
  const locked = useBridge((s) => s.locked);
  const weather = useBridge((s) => s.weather);
  const location = useBridge((s) => s.location);
  const offset = useBridge((s) => s.timeOffsetMs);
  const b = useBridge.getState();
  const [locating, setLocating] = useState(false);

  const activeWeather = WEATHERS.findIndex(
    (w) => w.precip.kind === locked.precip.kind && (w.precip.kind !== "none" || Math.abs(w.cloud - locked.cloud) < 0.3),
  );

  const locate = async () => {
    setLocating(true);
    const ok = await requestBrowserLocation();
    setLocating(false);
    if (ok) toast.success("已使用你的位置");
    else toast.error("無法取得位置，請檢查瀏覽器權限");
  };

  const patch = (l: Partial<LockedConditions>) => b.setLocked(l);

  return (
    <div className="flex flex-col gap-4 text-sm">
      <section>
        <h3 className="mb-1.5 text-xs text-white/55">場景</h3>
        <ul className="flex flex-col gap-1">
          {SCENES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={sceneId === s.id}
                onClick={() => b.setScene(s.id)}
                className={cn(
                  "flex h-11 w-full items-center justify-between rounded-xl px-3 transition-colors focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none",
                  sceneId === s.id ? "bg-white/15 text-[#ffc27a]" : "bg-white/5 text-white/80 hover:bg-white/10",
                )}
              >
                {s.name}
                <span className="text-xs text-white/40">{s.id}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs text-white/55">畫風</h3>
        <Seg label="畫風" value={style} onChange={b.setStyle} options={[{ v: "illustrated", t: "插畫" }, { v: "pixel", t: "像素" }]} />
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs text-white/55">天空與天氣</h3>
        <Seg label="同步模式" value={syncMode} onChange={b.setSyncMode} options={[{ v: "live", t: "同步現實" }, { v: "locked", t: "固定" }]} />

        {syncMode === "live" ? (
          <div className="flex flex-col gap-2 rounded-xl bg-white/5 p-3">
            <p className="flex items-center gap-2 text-white/85">
              <MapPin className="size-4 text-white/55" />
              {weather?.locationName ?? location?.name ?? (location ? `${location.lat}, ${location.lon}` : "中壢（預設）")}
            </p>
            <p className="text-white/70">
              {weather
                ? `${weatherLabel(weather.precip.kind, weather.cloud)} · ${Math.round(weather.tempC)}°C · ${weather.isDay ? "白天" : "夜晚"}`
                : "正在取得天氣…"}
            </p>
            <button
              type="button"
              onClick={locate}
              disabled={locating}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white/10 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none disabled:opacity-50"
            >
              <LocateFixed className="size-4" />
              {locating ? "定位中…" : "使用我的位置"}
            </button>
            {weather && (
              <p className="text-[11px] leading-snug text-white/40">
                {weather.source === "cwa" ? CWA_ATTRIBUTION : weather.source === "open-meteo" ? OPEN_METEO_ATTRIBUTION : ""}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl bg-white/5 p-3">
            <div className="flex items-center justify-between">
              <span className="text-white/70">時間</span>
              <span className="font-display text-lg tabular-nums">{fmtHour(locked.hour)}</span>
            </div>
            <Slider aria-label="固定時刻" className="py-4" min={0} max={24} step={0.5} value={[locked.hour]} onValueChange={(v) => patch({ hour: one(v) })} />
            <div role="radiogroup" aria-label="天氣" className="grid grid-cols-3 gap-1.5">
              {WEATHERS.map((w, i) => (
                <button
                  key={w.label}
                  type="button"
                  role="radio"
                  aria-checked={activeWeather === i}
                  onClick={() => patch({ precip: w.precip, cloud: w.cloud })}
                  className={cn(
                    "h-10 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none",
                    activeWeather === i ? "bg-[#ffc27a] font-medium text-black" : "bg-white/10 text-white/80 hover:bg-white/15",
                  )}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-1 rounded-xl bg-white/5 p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs text-white/55">展示模式：時間快轉</h3>
          <span className="text-xs text-white/80 tabular-nums">{fmtOffset(offset)}</span>
        </div>
        <Slider
          aria-label="時間快轉"
          className="py-4"
          min={-12 * 60}
          max={12 * 60}
          step={15}
          value={[Math.round(offset / 60000)]}
          onValueChange={(v) => b.setTimeOffset(one(v) * 60000)}
        />
        <button
          type="button"
          onClick={() => b.setTimeOffset(0)}
          disabled={offset === 0}
          className="h-10 rounded-xl bg-white/10 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none disabled:opacity-40"
        >
          回到現在
        </button>
      </section>
    </div>
  );
}
