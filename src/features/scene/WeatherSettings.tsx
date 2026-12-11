"use client";

import { useState } from "react";
import { CloudRain, CloudSun, LocateFixed, MapPin, Search, Sun } from "lucide-react";
import { Button, Input, SegmentedSelect, Slider, Switch, toast } from "@yuhuanowo/yunui";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { useBridge } from "@/engines/bridge/store";
import { defaultLocation } from "@/engines/bridge/derive";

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

/** The place whose sky the scene follows. */
/** How Nook knows where you are: the browser found you, you picked a city, or it guesses from your time zone. */
export type PlaceHow = "gps" | "search" | "guess";

/** The place weather follows, with how it was found (an unnamed position shows "定位到的位置" until its name arrives). */
export function useWeatherPlaceInfo(): { name: string; how: PlaceHow } {
  const location = useBridge((s) => s.location);
  if (!location) return { name: defaultLocation().name, how: "guess" };
  const how: PlaceHow = location.source === "search" ? "search" : "gps";
  const named = location.name && location.name !== "你的位置" ? location.name : null;
  return { name: named ?? "定位到的位置", how };
}

export function useWeatherPlace() {
  return useWeatherPlaceInfo().name;
}

/** One line for the scenes panel: what the sky is doing and why. */
export function weatherLine(s: ReturnType<typeof useBridge.getState>, place: string) {
  if (s.syncMode === "locked") return "天氣與時間：自己選的";
  const w = s.weather;
  if (!w) return `正在取得${place}的天氣…`;
  return `跟著${place}的天氣：${Math.round(w.tempC)}°C${w.precip.kind === "rain" ? "，下著雨" : ""}`;
}

/** Settings → 場景與天氣: everything about the sky over the scene, in one place. */
export function WeatherSettings() {
  const syncMode = useBridge((s) => s.syncMode);
  const locked = useBridge((s) => s.locked);
  const follow = useBridge((s) => s.followWeatherSound);
  const b = useBridge.getState();
  const current: Weather = locked.precip.kind === "rain" ? (locked.precip.intensity > 0.75 ? "storm" : "rain") : locked.cloud > 0.5 ? "cloudy" : "clear";
  return (
    <>
      <SettingsGroup title="天氣與時間">
        <SettingRow
          title="窗外的天氣"
          description={syncMode === "live" ? "跟著真實：外面下雨，場景也下雨；白天黑夜照當地時間。" : "自己選：固定一種天氣和時間。"}
          control={
            <SegmentedSelect
              options={[
                { value: "live", label: "跟著真實" },
                { value: "locked", label: "自己選" },
              ]}
              value={syncMode}
              onChange={(v) => b.setSyncMode(v as "live" | "locked")}
            />
          }
        />
        {syncMode === "locked" && (
          <div className="space-y-4 border-t border-border py-4">
            <SegmentedSelect
              options={WEATHER.map((w) => ({
                value: w.value,
                label: w.label,
                icon: w.icon,
              }))}
              value={current}
              onChange={(v) => b.setLocked(PRESET[v as Weather])}
            />
            <div className="grid grid-cols-[4rem_1fr_3rem] items-center gap-3 text-sm text-muted-foreground">
              <span>時間</span>
              <Slider label="場景時間" value={[locked.hour]} min={0} max={23} step={1} onValueChange={([h]) => b.setLocked({ hour: h })} />
              <span className="text-right tabular-nums">{hourLabel(locked.hour)}</span>
            </div>
          </div>
        )}
      </SettingsGroup>
      {syncMode === "live" && (
        <SettingsGroup title="地點" footer="位置只用來查天氣和日出日落，存在這台裝置。">
          <Place />
        </SettingsGroup>
      )}
      <SettingsGroup title="聲音">
        <SettingRow
          title="下雨時自動加雨聲"
          description="外面真的下雨，音景裡的雨聲會跟著出現。"
          control={<Switch label="下雨時自動加雨聲" checked={follow} onCheckedChange={(v) => b.setFollowWeatherSound(v)} />}
        />
      </SettingsGroup>
    </>
  );
}

interface Hit {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

/**
 * Open-Meteo matches Chinese names only in full (「台北市」, not 「台北」), so
 * try the name as typed, then with 市, then with 臺/台 swapped.
 */
async function searchPlaces(q: string): Promise<Hit[]> {
  const swap = (x: string) => (x.includes("臺") ? x.replaceAll("臺", "台") : x.replaceAll("台", "臺"));
  const tries = [q, ...(/[\u4e00-\u9fff]$/.test(q) && !q.endsWith("市") ? [`${q}市`, `${swap(q)}市`] : []), swap(q)];
  for (const t of [...new Set(tries)]) {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(t)}&count=5&language=zh`).catch(() => null);
    const j = (r?.ok ? await r.json() : {}) as { results?: Hit[] };
    if (j.results?.length) return j.results;
  }
  return [];
}

/** Where "real weather" is: your position (asked once, kept on this device) or a city you search for. */
function Place() {
  const location = useBridge((s) => s.location);
  const info = useWeatherPlaceInfo();
  const place = info.name;
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (l: { lat: number; lon: number; name?: string; source?: "gps" | "search" } | null) => {
    useBridge.getState().setLocation(l);
    setHits(null);
    setQ("");
  };
  return (
    <div className="space-y-3 py-4">
      <div className="flex items-center gap-2 text-sm">
        <MapPin className="size-4 text-muted-foreground" aria-hidden />
        <span className="flex-1">
          <b>{place}</b>
          <span className="text-muted-foreground">{info.how === "gps" ? "（定位到的位置）" : info.how === "search" ? "（你選的城市）" : "（依你的時區推測，不一定準）"}</span>
        </span>
        <Button
          size="sm"
          variant="secondary"
          loading={busy}
          onClick={() => {
            if (!navigator.geolocation) return toast.error("這個瀏覽器拿不到位置");
            setBusy(true);
            navigator.geolocation.getCurrentPosition(
              (p) => {
                setBusy(false);
                set({
                  lat: Math.round(p.coords.latitude * 100) / 100,
                  lon: Math.round(p.coords.longitude * 100) / 100,
                  source: "gps",
                });
              },
              () => {
                setBusy(false);
                toast.error("沒拿到位置", "瀏覽器沒有允許，改用搜尋城市吧。");
              },
              { timeout: 10_000, maximumAge: 3_600_000 },
            );
          }}
        >
          <LocateFixed className="size-3.5" />
          用我的位置
        </Button>
        {location && (
          <Button size="sm" variant="ghost" onClick={() => set(null)}>
            回到預設
          </Button>
        )}
      </div>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!q.trim()) return;
          setHits(await searchPlaces(q.trim()));
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋城市" aria-label="搜尋城市" />
        <Button type="submit" variant="secondary" disabled={!q.trim()}>
          <Search className="size-4" />
          搜尋
        </Button>
      </form>
      {hits && (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {hits.length === 0 && <li className="px-3 py-2 text-muted-foreground">找不到，換個寫法試試。</li>}
          {hits.map((h) => (
            <li key={`${h.latitude},${h.longitude}`}>
              <Button
                variant="ghost"
                className="h-auto w-full justify-start rounded-none px-3 py-2 font-normal"
                onClick={() => set({ lat: h.latitude, lon: h.longitude, name: h.name, source: "search" })}
              >
                {h.name}
                <span className="text-xs text-muted-foreground">{[h.admin1, h.country].filter(Boolean).join("，")}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
