"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Button, StatusIndicator, Toaster, applyTheme, toast } from "@yuhuanowo/yunui";
import { useRoomLive } from "@/features/rooms/store";
import { useRoomConnection } from "@/features/rooms/useRoomConnection";
import { registerServiceWorker } from "@/lib/pwa/register";
import { useAudioEngine } from "@/engines/audio/engine";
import { bridgeEvents, useBridge } from "@/engines/bridge/store";
import { setSound } from "@/features/mixer/actions";
import { getSpotifyEmbedUrl, useMusic } from "@/engines/music";
import { ExamCountdown } from "@/features/exams";
import { useSharedMix } from "@/features/mixer/useSharedMix";
import { useSessionRecorder } from "@/features/stats/recorder";
import { formatMs, useRemainingMs, useTimer, useTimerTicker } from "@/features/timer/store";
import { useSession } from "@/lib/auth/client";
import { useSync } from "@/lib/db/sync-client";
import { useWeatherSync } from "@/lib/weather/useWeatherSync";
import { Celebrate } from "./Celebrate";
import { PHASE_LABEL, quoteOfDay } from "./copy";
import { Dock } from "./Dock";
import { Hero } from "./Hero";
import { Palette } from "./Palette";
import { SettingsSheet } from "./SettingsSheet";
import { useRoomPrefs, useRoomUi } from "./store";
import { useRoomHotkeys } from "./useRoomHotkeys";

const subscribe = () => () => {};

/** Everything over the scene. Mounted client-side only (persisted prefs + clock). */
export function Room({ roomCode = null }: { roomCode?: string | null }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? <RoomInner roomCode={roomCode} /> : null;
}

function RoomInner({ roomCode }: { roomCode: string | null }) {
  const { data: session } = useSession();
  useAudioEngine();
  useTimerTicker();
  useSessionRecorder();
  useWeatherSync();
  useSync(session?.user?.id);
  useSharedMix();
  useRoomHotkeys();
  useIdle();
  useTitle();
  useSoundOnFirstGesture();
  useRoomConnection(roomCode);
  useCheers();
  useEffect(() => void registerServiceWorker(), []);
  useClockTheme();
  const live = useRoomLive((s) => s.room);

  const mode = useRoomPrefs((s) => s.mode);
  const showQuote = useRoomPrefs((s) => s.showQuote);

  return (
    <div className="nook-room pointer-events-none fixed inset-0 z-10 text-white">
      <div className="nook-ui nook-enter pointer-events-auto absolute top-[calc(var(--edge)-8px+env(safe-area-inset-top,0px))] left-[var(--edge)] flex items-center gap-2 max-sm:top-[calc(16px+env(safe-area-inset-top,0px))]">
        <p className="on-scene mr-2 text-[19px] font-semibold tracking-tight">窩 Nook</p>
        {live && (
          <Button variant="secondary" size="sm" onClick={() => useRoomUi.getState().openPanel("together")} className="bg-background/80 backdrop-blur-xl">
            <StatusIndicator status="online" pulse />
            {live.code} · {live.members.length} 人
          </Button>
        )}
        {mode !== "ambient" && (
          <div className="max-sm:hidden">
            <ExamCountdown />
          </div>
        )}
      </div>
      {showQuote && mode !== "ambient" && (
        <p className="nook-ui nook-enter on-scene absolute top-[calc(var(--edge)-2px)] right-[var(--edge)] max-w-[300px] text-right text-sm text-white/75 max-sm:hidden">
          {quoteOfDay()}
        </p>
      )}

      {/* full-size wrappers: the entrance transform must not change where absolute children sit */}
      <div className="nook-enter absolute inset-0">
        <Hero />
      </div>

      <div className="nook-enter absolute inset-0 [&>*]:pointer-events-auto">
        <Dock />
      </div>
      <SpotifyDock />
      <Celebrate />
      <SettingsSheet />
      <Palette />
      <Toaster position="top-center" theme="dark" />
    </div>
  );
}

/** Spotify must stay visible to play, and outlive the music panel. */
function SpotifyDock() {
  const source = useMusic((s) => s.source);
  const url = useMusic((s) => getSpotifyEmbedUrl(s));
  if (source !== "spotify" || !url) return null;
  return (
    <iframe
      title="Spotify 播放器"
      src={url}
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      loading="lazy"
      className="nook-ui pointer-events-auto absolute right-[var(--edge)] bottom-[84px] h-[80px] w-[min(352px,calc(100vw-32px))] rounded-xl border-0 max-sm:right-4 max-sm:bottom-[80px]"
    />
  );
}

/** Soft-hide the UI after 20 s of stillness (Flocus Clear mode, opacity .1). */
function useIdle() {
  useEffect(() => {
    let timer = 0;
    const set = (v: boolean) => {
      if (useRoomUi.getState().idle !== v) useRoomUi.getState().setIdle(v);
      document.documentElement.dataset.idle = String(v);
    };
    const busy = () => {
      const u = useRoomUi.getState();
      return u.panel !== null || u.settings || u.palette;
    };
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (busy() ? arm() : set(true)), 20_000);
    };
    const wake = () => {
      set(false);
      arm();
    };
    const evs = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    wake();
    return () => {
      window.clearTimeout(timer);
      evs.forEach((e) => window.removeEventListener(e, wake));
      delete document.documentElement.dataset.idle;
    };
  }, []);
}

function useTitle() {
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const remaining = useRemainingMs();
  useEffect(() => {
    document.title = status === "running" ? `${formatMs(remaining)} ${PHASE_LABEL[phase]}・Nook 窩` : "Nook 窩";
  }, [status, phase, remaining]);
}

/** Someone in the room cheered. */
function useCheers() {
  const c = useRoomLive((s) => s.cheers);
  useEffect(() => {
    if (c) toast.success(`${c.name} 幫大家打氣`, "一起撐下去");
  }, [c]);
}

/** Sound is on by default; it starts at the first click or key (autoplay rules). */
function useSoundOnFirstGesture() {
  useEffect(() => {
    const go = () => {
      off();
      if (useRoomPrefs.getState().sound && !useBridge.getState().soundOn) setSound(true);
    };
    const off = () => {
      window.removeEventListener("pointerdown", go, true);
      window.removeEventListener("keydown", go, true);
    };
    window.addEventListener("pointerdown", go, true);
    window.addEventListener("keydown", go, true);
    return off;
  }, []);
}

/** The clock accent is a YunUI brand palette on <html>; the colon blink is a data flag CSS reads. */
function useClockTheme() {
  const accent = useRoomPrefs((s) => s.accent);
  const blink = useRoomPrefs((s) => s.blink);
  useEffect(() => applyTheme({ brand: accent }), [accent]);
  useEffect(() => {
    document.documentElement.dataset.blink = String(blink);
  }, [blink]);
}
