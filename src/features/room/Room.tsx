"use client";

import { createPortal } from "react-dom";

import { useSocialRefresh } from "@/features/rooms/socialStore";
import { LocalFloat } from "@/features/music/LocalFloat";
import { LoginDialog, openLogin } from "@/features/account/LoginDialog";
import { useNowPlaying } from "@/features/music/nowPlaying";
import { useNow } from "@/lib/useNow";
import { useAccountSettings } from "@/lib/account-settings";
import { useCalendarSync } from "@/features/account/useCalendarSync";
import { AlarmOverlay } from "@/features/alarms/AlarmOverlay";
import { useAlarmTicker } from "@/features/alarms/useAlarmTicker";
import { resetNetworkTime, syncNetworkTime } from "@/lib/clock";
import { useEffect, useSyncExternalStore } from "react";
import { StatusIndicator, Toaster, Toolbar, ToolbarItem, applyTheme, toast } from "@yuhuanowo/yunui";
import { useRoomLive } from "@/features/rooms/store";
import { useRoomConnection } from "@/features/rooms/useRoomConnection";
import { registerServiceWorker } from "@/lib/pwa/register";
import { useAudioEngine } from "@/engines/audio/engine";
import { useBridge } from "@/engines/bridge/store";
import { setSound } from "@/features/mixer/actions";
import { ExamCountdown } from "@/features/exams";
import { useSharedMix } from "@/features/mixer/useSharedMix";
import { useSessionRecorder } from "@/features/stats/recorder";
import { formatMs, useRemainingMs, useTimer, useTimerTicker } from "@/features/timer/store";
import { useSessionUser } from "@/lib/auth/session-client";
import { useSync } from "@/lib/db/sync-client";
import { useWeatherSync } from "@/lib/weather/useWeatherSync";
import { Celebrate } from "./Celebrate";
import { SpotifyFloat } from "@/features/music/SpotifyFloat";
import { MediaFloat } from "@/features/music/MediaFloat";
import { useSleepTimerRunner } from "@/features/mixer/sleep";
import { useWakeLock } from "./useWakeLock";
import { PHASE_LABEL, quoteOfDay } from "./copy";
import { Dock } from "./Dock";
import { WidgetLayer } from "@/features/widgets/WidgetLayer";
import { useScenePrefs } from "@/features/scene/scenePrefs";
import { RoomMenu } from "./RoomMenu";
import { useWidgets } from "@/features/widgets/store";
import { Hero } from "./Hero";
import { Palette } from "./Palette";
import { ShortcutsDialog } from "./Shortcuts";
import { SettingsSheet } from "./SettingsSheet";
import { useRoomPrefs, useRoomUi } from "./store";
import { useRoomHotkeys } from "./useRoomHotkeys";

const subscribe = () => () => {};

// dev-only handles for automated visual checks (ring an alarm, fire the celebration…)
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  void Promise.all([import("@/features/alarms/store"), import("./store"), import("@/features/widgets/store"), import("@/lib/db/local"), import("@/engines/bridge/store")]).then(([a, r, w, d, b]) => {
    (window as unknown as { __nook: unknown }).__nook = { alarms: a.useAlarms, ui: r.useRoomUi, prefs: r.useRoomPrefs, widgets: w.useWidgets, db: d, bridge: b.useBridge };
  });
}

/** Everything over the scene. Mounted client-side only (persisted prefs + clock). */
export function Room({ roomCode = null }: { roomCode?: string | null }) {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return mounted ? <RoomInner roomCode={roomCode} /> : null;
}

function RoomInner({ roomCode }: { roomCode: string | null }) {
  const userId = useSessionUser((s) => s.user?.id);
  const accountName = useSessionUser((s) => s.user?.name);
  // signed in, the account's name is the one study rooms show
  useEffect(() => {
    if (accountName) useRoomPrefs.getState().set({ name: accountName.slice(0, 24) });
  }, [accountName]);
  useEffect(() => void useSessionUser.getState().refresh(), []);
  // the opening entrance is over: later widget mounts (page switches) skip its wait
  useEffect(() => {
    const id = window.setTimeout(() => (document.documentElement.dataset.booted = "true"), 1200);
    return () => window.clearTimeout(id);
  }, []);
  useAudioEngine();
  useTimerTicker();
  useSessionRecorder();
  useWeatherSync();
  useScenePrefs();
  useSync(userId);
  useAccountSettings(userId);
  useCalendarSync(userId);
  useSocialRefresh(userId);
  useSharedMix();
  useRoomHotkeys();
  useIdle();
  useNight();
  useTitle();
  useSoundOnFirstGesture();
  useRoomConnection(roomCode);
  useCheers();
  useEffect(() => void registerServiceWorker(), []);
  useClockTheme();
  usePanelFlag();
  useSleepTimerRunner();
  useWakeLock();
  useAlarmTicker();
  useNowPlaying();
  useNetworkTime();
  useAuthErrorNotice();
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (!q.has("login")) return;
    openLogin();
    q.delete("login");
    history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : "") + location.hash);
  }, []);
  // which Spotify app this site uses is set on the server (asked once, remembered)
  useEffect(() => void import("@/features/music/spotify-auth").then((m) => m.loadSiteClientId()), []);
  // back from Google's calendar consent: open 設定 → 帳號, where the link is made (and errors shown)
  useEffect(() => {
    if (/[?&]calendar=/.test(location.search)) useRoomUi.getState().setSettings(true, "account");
  }, []);
  useEffect(() => {
    if (location.search.includes("spotify_login")) void import("@/features/music/spotify-auth").then((m) => m.resumeSpotifyLoginAfterHop());
  }, []);
  const live = useRoomLive((s) => s.room);

  const mode = useRoomPrefs((s) => s.mode);
  const showQuote = useRoomPrefs((s) => s.showQuote);

  return (
    <div className="nook-room pointer-events-none fixed inset-0 z-10 text-white">
      {/* z-30: above the widget layer (a scrolling 主畫面 passes under the top bar and the dock) */}
      <div className="nook-ui nook-enter pointer-events-auto absolute z-30 top-[calc(var(--edge)-8px+env(safe-area-inset-top,0px))] left-[var(--edge)] flex items-center gap-2 max-sm:top-[calc(12px+env(safe-area-inset-top,0px))] max-sm:h-11">
        <p className="on-scene mr-1 flex items-baseline gap-1.5 text-lg font-semibold">
          窩<span className="font-clock-pixel text-xl font-medium">Nook</span>
        </p>
        {(live || mode !== "ambient") && (
          <Toolbar label="房間資訊" className="max-sm:hidden">
            {live && (
              <ToolbarItem label="一起讀的房間" icon={<StatusIndicator status="online" pulse />} onClick={() => useRoomUi.getState().openPanel("together")}>
                <span className="tabular-nums">
                  {live.members.length} 人在房間 {live.code}
                </span>
              </ToolbarItem>
            )}
            {mode !== "ambient" && <ExamCountdown />}
          </Toolbar>
        )}
      </div>
      {showQuote && mode !== "ambient" && (
        <p className="nook-ui nook-enter on-scene absolute top-[calc(var(--edge)-2px)] right-[var(--edge)] max-w-[300px] text-right text-sm text-white/75 max-sm:hidden">{quoteOfDay()}</p>
      )}

      {/* full-size wrappers: the entrance transform must not change where absolute children sit */}
      <div className="nook-enter absolute inset-0">
        <div className="nook-stage absolute inset-0">
          <Hero />
        </div>
      </div>

      {/* keyed by page: switching pages mounts fresh widgets (they pop in), nothing glides across */}
      <WidgetLayer key={mode} />
      <div className="nook-enter absolute inset-0 z-30 [&>*]:pointer-events-auto">
        <Dock />
      </div>
      <RoomMenu />
      <SpotifyFloat />
      <MediaFloat />
      <LocalFloat />
      <Celebrate />
      <AlarmOverlay />
      <SettingsSheet />
      <LoginDialog />
      <Palette />
      <NightGlass />
      <ShortcutsDialog />
      <Toaster position="top-center" theme="dark" />
    </div>
  );
}

/** the red glass sits over everything (the scene too), so it lives on <body>, outside the room's stacking context */
function NightGlass() {
  const host = useSyncExternalStore(
    () => () => {},
    () => document.body,
    () => null,
  );
  return host
    ? createPortal(
        <>
          <div className="nook-night-grey" aria-hidden />
          <div className="nook-night" aria-hidden />
        </>,
        host,
      )
    : null;
}

/** 22:00–6:00 with 夜間紅光 on: idle turns the screen a dim red (StandBy's night mode). */
function useNight() {
  const on = useRoomPrefs((s) => s.nightRed);
  const now = useNow(60_000);
  const h = new Date(now).getHours();
  const night = on && (h >= 22 || h < 6);
  useEffect(() => {
    document.documentElement.dataset.night = String(night);
    return () => void delete document.documentElement.dataset.night;
  }, [night]);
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
      return u.panel !== null || u.settings || u.palette || useWidgets.getState().editing;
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
    document.title = status === "running" ? `${formatMs(remaining)} ${PHASE_LABEL[phase]}中 — Nook 窩` : "Nook 窩";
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
/** Tell CSS when a floating panel is open (the clock's own controls step aside). */
function usePanelFlag() {
  const open = useRoomUi((s) => s.panel !== null);
  useEffect(() => {
    document.documentElement.dataset.panel = open ? "open" : "closed";
  }, [open]);
}

function useClockTheme() {
  const accent = useRoomPrefs((s) => s.accent);
  const neutral = useRoomPrefs((s) => s.neutral);
  const blink = useRoomPrefs((s) => s.blink);
  const contrast = useRoomPrefs((s) => s.highContrast);
  const sceneAccent = useRoomPrefs((s) => s.sceneAccent);
  useEffect(() => {
    document.documentElement.dataset.sceneAccent = String(sceneAccent);
  }, [sceneAccent]);
  // accent follows brand: YunUI's charts, gauges and progress take the chosen 主色 too
  useEffect(() => applyTheme({ brand: accent, accent, accentSource: "brand", neutral }), [accent, neutral]);
  useEffect(() => {
    document.documentElement.dataset.blink = String(blink);
    document.documentElement.dataset.contrast = String(contrast);
  }, [blink, contrast]);
}

/** 網路校時: measure the device clock against the server now and every 30 minutes. */
function useNetworkTime() {
  const on = useRoomPrefs((s) => s.netTime);
  useEffect(() => {
    if (!on) return resetNetworkTime();
    void syncNetworkTime();
    const id = window.setInterval(() => void syncNetworkTime(), 30 * 60_000);
    return () => {
      window.clearInterval(id);
      resetNetworkTime();
    };
  }, [on]);
}

const AUTH_ERRORS: Record<string, string> = {
  access_denied: "你在登入頁按了取消。",
  account_not_linked: "這個信箱已經用別的方式註冊過，先用原本的方式登入，再到帳號頁連結。",
  email_not_found: "這個登入方式沒有提供信箱，換一個方式試試。",
  state_mismatch: "登入逾時或在別的分頁開始的，再按一次登入。",
  invalid_code: "登入逾時了，再按一次登入。",
  unable_to_link_account: "這個帳號已經連結到別人了。",
};

/** OAuth comes back with ?error=… when something went wrong; say what, then tidy the URL. */
function useAuthErrorNotice() {
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const err = q.get("error");
    // a calendar link that failed is explained by 設定 → 帳號 (CalendarServices), not as a sign-in
    if (!err || q.has("calendar")) return;
    toast.error("登入沒有完成", AUTH_ERRORS[err] ?? `${err.replaceAll("_", " ")}，再試一次。`);
    q.delete("error");
    q.delete("error_description");
    history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : "") + location.hash);
  }, []);
}
