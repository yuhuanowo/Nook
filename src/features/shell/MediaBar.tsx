"use client";

import { signIn, signOut, useSession } from "@/lib/auth/client";
import {
  Expand, Image as ImageIcon, LayoutGrid, LogIn, LogOut, Music2, MoreHorizontal, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { useBridge } from "@/engines/bridge/store";
import { getSpotifyEmbedUrl, useMusic, YOUTUBE_STATIONS, type SourceId } from "@/engines/music";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { toggleFullscreen } from "./actions";
import { IconBtn } from "./widgets/WidgetLayer";
import { listWidgets } from "./widgets/registry";
import { toggleWidget, useWidgets, openWidget } from "./widgets/store";
import { useNowPlaying } from "./musicAdapter";
import { useUi, usePrefs, type ClockStyle, type LayoutMode } from "./store";

const one = (v: number | readonly number[]) => (Array.isArray(v) ? v[0] : (v as number));
const trigger =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none aria-expanded:bg-white/10";

export function MediaBar() {
  const m = useNowPlaying();
  return (
    <div className="idle-fade pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center p-2 sm:p-4">
      <div className="glass pointer-events-auto grid w-full max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl px-2 py-1.5 sm:px-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="hidden size-10 shrink-0 items-center justify-center rounded-lg bg-white/10 sm:flex">
            <Music2 className="size-4 text-white/60" />
          </div>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-medium">{m.title}</p>
            <p className="truncate text-xs text-white/55">{m.artist}</p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <IconBtn label="上一首" onClick={m.prev} className={cn(!m.available && "opacity-40")}>
            <SkipBack className="size-5" />
          </IconBtn>
          <button
            type="button"
            aria-label={m.playing ? "暫停音樂" : "播放音樂"}
            onClick={m.toggle}
            className={cn(
              "inline-flex size-11 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-[#ffc27a] focus-visible:outline-none",
              !m.available && "opacity-50",
            )}
          >
            {m.playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-px" />}
          </button>
          <IconBtn label="下一首" onClick={m.next} className={cn(!m.available && "opacity-40")}>
            <SkipForward className="size-5" />
          </IconBtn>
        </div>

        <div className="flex items-center justify-end gap-0.5">
          <WidgetsMenu />
          <IconBtn label="場景設定" onClick={() => openWidget("scene")}>
            <ImageIcon className="size-5" />
          </IconBtn>
          <VolumePopover />
          <MoreMenu />
        </div>
      </div>
    </div>
  );
}

function WidgetsMenu() {
  useWidgets((s) => s.open);
  useWidgets((s) => s.dockActive);
  const layout = usePrefs((s) => s.layout);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="工具視窗" title="工具視窗" className={cn(trigger, "hidden sm:inline-flex")}>
        <LayoutGrid className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{layout === "free" ? "開關視窗" : "打開面板"}</DropdownMenuLabel>
          {listWidgets().map((w, i) => (
            <DropdownMenuItem key={w.id} className="min-h-10" onClick={() => toggleWidget(w.id)}>
              <w.icon className="size-4" />
              {w.title}
              <span className="ml-auto text-xs text-white/40">{w.hotkey ?? i + 1}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function VolumePopover() {
  const master = useBridge((s) => s.masterVolume);
  const soundOn = useBridge((s) => s.soundOn);
  const Icon = !soundOn || master === 0 ? VolumeX : master < 0.5 ? Volume1 : Volume2;
  return (
    <Popover>
      <PopoverTrigger aria-label="音量" title="音量" className={trigger}>
        <Icon className="size-5" />
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-64 gap-1 p-3">
        <label className="text-xs text-muted-foreground" htmlFor="vol-master">總音量（環境音）</label>
        <div className="flex items-center gap-3">
          <Slider
            id="vol-master"
            aria-label="總音量"
            className="py-4"
            min={0}
            max={100}
            value={[Math.round(master * 100)]}
            onValueChange={(v) => useBridge.getState().setMasterVolume(one(v) / 100)}
          />
          <span className="w-8 text-right text-xs tabular-nums">{Math.round(master * 100)}</span>
        </div>
        <MusicControls />
      </PopoverContent>
    </Popover>
  );
}

const SOURCES: { id: SourceId; label: string }[] = [
  { id: "generative", label: "生成" },
  { id: "library", label: "曲庫" },
  { id: "youtube", label: "YouTube" },
  { id: "spotify", label: "Spotify" },
];

function MusicControls() {
  const volume = useMusic((s) => s.volume);
  const source = useMusic((s) => s.source);
  const station = useMusic((s) => s.youtubeStation);
  const spotifyUrl = useMusic((s) => s.spotifyUrl);
  const embed = getSpotifyEmbedUrl({ spotifyUrl });
  return (
    <>
      <label className="mt-2 text-xs text-muted-foreground" htmlFor="vol-music">音樂音量</label>
      <div className="flex items-center gap-3">
        <Slider
          id="vol-music"
          aria-label="音樂音量"
          className="py-4"
          min={0}
          max={100}
          value={[Math.round(volume * 100)]}
          onValueChange={(v) => useMusic.getState().setVolume(one(v) / 100)}
        />
        <span className="w-8 text-right text-xs tabular-nums">{Math.round(volume * 100)}</span>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">音樂來源</div>
      <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="音樂來源">
        {SOURCES.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={source === o.id}
            className={cn(
              "min-h-9 rounded-lg px-1 text-xs transition-colors",
              source === o.id ? "bg-white/20 text-white" : "text-white/60 hover:bg-white/10",
            )}
            onClick={() => void useMusic.getState().setSource(o.id).then((r) => r.message && toast(r.message))}
          >
            {o.label}
          </button>
        ))}
      </div>
      {source === "youtube" && (
        <>
          <select
            aria-label="YouTube 電台"
            className="mt-1 rounded-lg bg-white/10 p-2 text-xs text-white"
            value={station}
            onChange={(e) => useMusic.getState().setYoutubeStation(e.target.value)}
          >
            {YOUTUBE_STATIONS.map((st) => (
              <option key={st.id} value={st.id} className="text-black">{st.name}</option>
            ))}
          </select>
          <p className="text-[10px] leading-tight text-white/40">YouTube 音訊無法經過總音量與混音，僅受此滑桿控制。</p>
        </>
      )}
      {source === "spotify" && (
        <>
          <input
            aria-label="Spotify 分享連結"
            placeholder="貼上 Spotify 播放清單連結"
            defaultValue={spotifyUrl}
            className="mt-1 rounded-lg bg-white/10 p-2 text-xs text-white placeholder:text-white/40"
            onChange={(e) => useMusic.getState().setSpotifyUrl(e.target.value)}
          />
          {embed && (
            <iframe
              title="Spotify"
              src={embed}
              width="100%"
              height="152"
              allow="encrypted-media"
              loading="lazy"
              className="mt-1 rounded-xl border-0"
            />
          )}
        </>
      )}
    </>
  );
}

function MoreMenu() {
  const prefs = usePrefs();
  const { data: session } = useSession();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="更多" title="更多" className={trigger}>
        <MoreHorizontal className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>版面</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={prefs.layout} onValueChange={(v) => prefs.set({ layout: v as LayoutMode })}>
            <DropdownMenuRadioItem value="free" className="min-h-10">自由佈局</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dock" className="min-h-10">整齊 dock</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>時鐘</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={prefs.clockStyle} onValueChange={(v) => prefs.set({ clockStyle: v as ClockStyle })}>
            <DropdownMenuRadioItem value="classic" className="min-h-10">經典</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="minimal" className="min-h-10">極簡細體</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="mono" className="min-h-10">等寬</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuItem className="min-h-10" onClick={() => prefs.set({ hour12: !prefs.hour12 })}>
            {prefs.hour12 ? "改用 24 小時制" : "改用 12 小時制"}
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-10" onClick={() => prefs.set({ showSeconds: !prefs.showSeconds })}>
            {prefs.showSeconds ? "隱藏秒數" : "顯示秒數"}
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-10" onClick={() => prefs.set({ showDate: !prefs.showDate })}>
            {prefs.showDate ? "隱藏日期" : "顯示日期"}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-10" onClick={toggleFullscreen}>
          <Expand className="size-4" /> 全螢幕
          <span className="ml-auto text-xs text-white/40">F</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-10" onClick={() => useUi.getState().setHelp(true)}>
          快速鍵說明
          <span className="ml-auto text-xs text-white/40">?</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-10" onClick={() => useUi.getState().setPalette(true)}>
          指令面板
          <span className="ml-auto text-xs text-white/40">Ctrl K</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {session?.user ? (
          <DropdownMenuItem className="min-h-10" onClick={() => void signOut()}>
            <LogOut className="size-4" />
            <span className="truncate">登出（{session.user.name ?? session.user.email}）</span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem className="min-h-10" onClick={() => void signIn.social({ provider: "google" })}>
            <LogIn className="size-4" /> 登入以同步
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
