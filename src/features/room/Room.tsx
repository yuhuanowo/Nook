"use client";

import { usePresence } from "@/features/rooms/usePresence";
import { useSocialRefresh } from "@/features/rooms/socialStore";
import { LocalFloat } from "@/features/music/LocalFloat";
import { openLogin } from "./store";
import { useNowPlaying } from "@/features/music/nowPlaying";
import { useAccountSettings } from "@/lib/account-settings";
import { useCalendarSync } from "@/features/account/useCalendarSync";
import { AlarmOverlay } from "@/features/alarms/AlarmOverlay";
import { useAlarmTicker } from "@/features/alarms/useAlarmTicker";
import { resetNetworkTime, syncNetworkTime } from "@/lib/clock";
import { useEffect, useSyncExternalStore } from "react";
import { StatusIndicator, Toaster, Toolbar, ToolbarItem, applyTheme, toast } from "@yuhuanowo/yunui";
import { useRoomLive } from "@/features/rooms/store";
import { joinGroup } from "@/features/rooms/group";
import { useRoomConnection } from "@/features/rooms/useRoomConnection";
import { registerServiceWorker } from "@/lib/pwa/register";
import { useAudioEngine } from "@/engines/audio/engine";
import { useBridge } from "@/engines/bridge/store";
import { setSound } from "@/features/mixer/actions";
import { ExamCountdown } from "@/features/exams";
import { useSharedMix } from "@/features/mixer/useSharedMix";
import { useSessionRecorder } from "@/features/stats/recorder";
import { StillThere } from "@/features/timer/StillThere";
import { useAwayGuard } from "@/features/timer/useAwayGuard";
import { LockLayer } from "@/features/focus/LockLayer";
import { useStudyReminder } from "@/features/stats/reminder";
import { useQualityLevel } from "@/engines/quality";
import { useAppBadge } from "@/features/focus/useAppBadge";
import { formatTimer, useTimer, useTimerReading, useTimerTicker } from "@/features/timer/store";
import { useSessionUser } from "@/lib/auth/session-client";
import { useSync, useSyncStatus } from "@/lib/db/sync-client";
import { useWeatherSync } from "@/lib/weather/useWeatherSync";
import { Celebrate } from "./Celebrate";
import { SpotifyFloat } from "@/features/music/SpotifyFloat";
import { MediaFloat } from "@/features/music/MediaFloat";
import { useSleepTimerRunner } from "@/features/mixer/sleep";
import { useWakeLock } from "./useWakeLock";
import { quoteOfDay } from "./copy";
import { Dock } from "./Dock";
import { WidgetLayer } from "@/features/widgets/WidgetLayer";
import { useScenePrefs } from "@/features/scene/scenePrefs";
import { RoomMenu } from "./RoomMenu";
import { useWidgets } from "@/features/widgets/store";
import { Hero } from "./Hero";
import { LoginMount, PaletteMount, SettingsMount, ShortcutsMount } from "./lazy-dialogs";
import { useCompanionObserver } from "@/features/agent/observer";
import { useRoomPrefs, useRoomUi } from "./store";
import { useRoomHotkeys } from "./useRoomHotkeys";
import { SiteNotice } from "./SiteNotice";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";
import { useMedia } from "@/lib/useMedia";

const subscribe = () => () => {};

// handles for the browser tests and visual checks (ring an alarm, fire the celebration…): see lib/test-hooks
if (typeof window !== "undefined" && (process.env.NODE_ENV !== "production" || process.env.NOOK_E2E === "1")) {
  void Promise.all([
    import("@/features/alarms/store"),
    import("./store"),
    import("@/features/widgets/store"),
    import("@/lib/db/local"),
    import("@/engines/bridge/store"),
    import("@/features/agent/observer"),
    import("@/features/agent/chat"),
    import("@/features/timer/store"),
    import("@/engines/audio/graph"),
    import("./pip-draw"),
    import("@/features/focus/lock"),
  ]).then(([a, r, w, d, b, o, c, t, g, pip, lock]) => {
    (window as unknown as { __nook: unknown }).__nook = {
      alarms: a.useAlarms,
      ui: r.useRoomUi,
      prefs: r.useRoomPrefs,
      widgets: w.useWidgets,
      db: d,
      bridge: b.useBridge,
      companion: { raise: o.raise, chat: c.useChat },
      timer: t.useTimer,
      sync: useSyncStatus,
      audio: g.getAudioGraph,
      lock: { engage: lock.engageLock, state: lock.useLock },
      // one frame of what picture-in-picture shows, as a data URL (the window itself can't open headless)
      pipFrame: (w = 960, h = 540) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        pip.createPipPainter(c)();
        return c.toDataURL("image/png");
      },
    };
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
  // the HTML-only first paint (BootPaint) has done its job; its CSS fades it out over this room's entrance
  // the HTML-only first paint fades out (CSS) and then goes: a see-through copy of the clock and date left in the
  // page would still be found by queries and assistive tech
  useEffect(() => {
    const boot = document.getElementById("boot-paint");
    if (!boot) return;
    boot.setAttribute("data-done", "");
    // emptied, not removed: the container is React's (removing it breaks the next render), its inner HTML is not
    const gone = () => boot.replaceChildren();
    boot.addEventListener("animationend", gone, { once: true });
    const t = window.setTimeout(gone, 1500); // reduced motion: no animation, no animationend
    return () => window.clearTimeout(t);
  }, []);
  // the opening entrance is over: later widget mounts (page switches) skip its wait
  useEffect(() => {
    const id = window.setTimeout(() => (document.documentElement.dataset.booted = "true"), 1200);
    return () => window.clearTimeout(id);
  }, []);
  useAudioEngine();
  useTimerTicker();
  useSessionRecorder();
  useAwayGuard();
  useStudyReminder();
  useQualityLevel();
  useAppBadge();
  useWeatherSync();
  useScenePrefs();
  useSync(userId);
  useAccountSettings(userId);
  useCalendarSync(userId);
  useSocialRefresh(userId);
  usePresence(userId);
  useSharedMix();
  useRoomHotkeys();
  useIdle();
  useTitle();
  useSoundOnFirstGesture();
  useRoomConnection(roomCode);
  useCheers();
  useEffect(() => void registerServiceWorker(), []);
  useClockTheme();
  usePanelFlag();
  useCompanionObserver();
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
  const t = useTranslations("room");
  const phone = useMedia("(max-width: 639px)");
  // last of this room's effects (they run in order): once it is set, the keys, timers and the rest above are live.
  // The browser tests wait for it before pressing keys (a key pressed earlier, on a busy machine, went nowhere).
  // Counted: moving between pages keeps the previous page's room mounted-then-hidden, and its cleanup may come after.
  useEffect(() => {
    const h = document.documentElement;
    h.dataset.roomReady = String(Number(h.dataset.roomReady ?? 0) + 1);
    return () => {
      const n = Number(h.dataset.roomReady ?? 1) - 1;
      if (n > 0) h.dataset.roomReady = String(n);
      else delete h.dataset.roomReady;
    };
  }, []);

  return (
    <div className="nook-room pointer-events-none fixed inset-0 z-10 text-white">
      {/* z-30: above the widget layer (a scrolling 主畫面 passes under the top bar and the dock) */}
      <div className="nook-ui nook-enter pointer-events-auto absolute z-30 top-[var(--bar-top)] left-[var(--edge)] flex items-center gap-2 max-sm:h-11">
        <p className="on-scene mr-1 flex items-baseline gap-1.5 text-lg font-semibold">
          {t("brand")}
          <span className="font-clock-pixel text-xl font-medium">Nook</span>
        </p>
        {(phone ? mode !== "ambient" : live || mode !== "ambient") && (
          // phones: no room beside the brand and the mode bar, so the chip sits on its own row below them
          <Toolbar label={t("bar.info")} className={phone ? "absolute top-full left-0 mt-2 max-w-[calc(100vw-32px)]" : undefined}>
            {live && !phone && (
              <ToolbarItem label={t("together.label")} icon={<StatusIndicator status="online" pulse />} onClick={() => useRoomUi.getState().openPanel("together")}>
                <span className="tabular-nums">{t("together.members", { n: live.members.length, code: live.code })}</span>
              </ToolbarItem>
            )}
            {mode !== "ambient" && <ExamCountdown />}
          </Toolbar>
        )}
      </div>
      {showQuote && mode !== "ambient" && (
        <p className="nook-ui nook-enter on-scene absolute top-[calc(var(--bar-top)+6px)] right-[var(--edge)] max-w-[300px] text-right text-sm text-white/75 max-sm:hidden">{quoteOfDay()}</p>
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
      <SiteNotice />
      <RoomMenu />
      <SpotifyFloat />
      <MediaFloat />
      <LocalFloat />
      <Celebrate />
      <AlarmOverlay />
      <StillThere />
      <LockLayer />
      <SettingsMount />
      <LoginMount />
      <PaletteMount />
      <ShortcutsMount />
      <Toaster position="top-center" theme="dark" />
    </div>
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
    // back on the page (another tab, a locked phone): show the controls, e.g. 繼續 after 離開太久，已經先暫停了
    const back = () => document.visibilityState === "visible" && wake();
    document.addEventListener("visibilitychange", back);
    wake();
    return () => {
      window.clearTimeout(timer);
      evs.forEach((e) => window.removeEventListener(e, wake));
      document.removeEventListener("visibilitychange", back);
      delete document.documentElement.dataset.idle;
    };
  }, []);
}

function useTitle() {
  const status = useTimer((s) => s.status);
  const phase = useTimer((s) => s.phase);
  const { ms, up } = useTimerReading();
  const t = useTranslations("room");
  const text = formatTimer(ms, up);
  useEffect(() => {
    document.title = status === "running" ? t("titleRunning", { time: text, phase: up ? t("hero.modeStopwatch") : t(`phase.${phase}`) }) : t("title");
  }, [status, phase, text, up, t]);
}

/** Someone in the room cheered, reacted to me, asked everyone to focus together, or finished a group focus. */
function useCheers() {
  const c = useRoomLive((s) => s.cheers);
  const r = useRoomLive((s) => s.reaction);
  const invite = useRoomLive((s) => s.invite);
  const done = useRoomLive((s) => s.groupDone);
  useEffect(() => {
    const t = tr("room");
    if (c) toast.success(t("cheer.title", { name: c.name }), t("cheer.body"));
  }, [c]);
  useEffect(() => {
    const t = tr("social");
    if (r) toast.success(t("react.got", { name: r.name, what: t(`react.${r.kind}`) }));
  }, [r]);
  useEffect(() => {
    const t = tr("social");
    if (invite)
      toast.info(t("group.invite", { name: invite.byName, n: invite.minutes }), t("group.inviteBody"), {
        id: `group-${invite.id}`,
        duration: 30_000,
        action: { label: t("group.join"), onClick: () => void joinGroup(invite) },
      });
  }, [invite]);
  useEffect(() => {
    const t = tr("social");
    if (!done) return;
    const body = done.mine ? t("group.doneYou") : done.names.length ? t("group.doneOthers", { names: done.names.join("、") }) : t("group.doneNobody");
    toast.success(t("group.doneTitle", { n: done.names.length, m: done.minutes }), body);
  }, [done]);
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
  // the companion is one of the tool panels (data-sheet also marks it, for the widgets it covers)
  const open = useRoomUi((s) => s.panel !== null);
  const sheet = useRoomUi((s) => s.panel === "companion");
  useEffect(() => {
    document.documentElement.dataset.panel = open ? "open" : "closed";
  }, [open]);
  useEffect(() => {
    document.documentElement.dataset.sheet = sheet ? "open" : "closed";
  }, [sheet]);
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

const AUTH_ERRORS = ["access_denied", "account_not_linked", "email_not_found", "state_mismatch", "invalid_code", "unable_to_link_account"] as const;

/** OAuth comes back with ?error=… when something went wrong; say what, then tidy the URL. */
function useAuthErrorNotice() {
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const err = q.get("error");
    // a calendar link that failed is explained by 設定 → 帳號 (CalendarServices), not as a sign-in
    if (!err || q.has("calendar")) return;
    const t = tr("room");
    const known = AUTH_ERRORS.find((k) => k === err);
    toast.error(t("auth.failed"), known ? t(`auth.${known}`) : t("auth.retry", { err: err.replaceAll("_", " ") }));
    q.delete("error");
    q.delete("error_description");
    history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : "") + location.hash);
  }, []);
}
