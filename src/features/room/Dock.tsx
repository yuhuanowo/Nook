"use client";

import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  AudioLines,
  Cloud,
  Flame,
  House,
  LayoutDashboard,
  LayoutGrid,
  Image as ImageIcon,
  FolderOpen,
  ListChecks,
  CircleUserRound,
  Maximize,
  Minimize,
  Music2,
  Settings2,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import { Badge, Separator, Toolbar, ToolbarItem, cn } from "@yuhuanowo/yunui";
import { minutesByDay, streak } from "@/features/stats/aggregate";
import { getDb } from "@/lib/db/local";
import { studyDay } from "@/lib/db/types";
import { inFloatingLayer } from "@/lib/floating-layer";
import { useRoomLive } from "@/features/rooms/store";
import { useWidgets } from "@/features/widgets/store";
import { openLogin, useRoomPrefs, useRoomUi, type Mode, type Panel } from "./store";
import { preloadDialogs, preloadSettings } from "./lazy-dialogs";
import { useFullscreen } from "./useFullscreen";
import { useSessionUser } from "@/lib/auth/session-client";
import { NudgeBubble } from "@/features/agent/NudgeBubble";
import { useStudyDoc } from "@/features/library/doc-store";
import { useTranslations } from "next-intl";
import { useMedia } from "@/lib/useMedia";
import { useNow } from "@/lib/useNow";

// rarely opened panels (chat UI, rooms) load on first open, not with the room
const loadCompanion = () => import("@/features/agent/CompanionSheet");
// tasks pull in dnd-kit for drag-to-reorder
const loadTasks = () => import("./panels/TasksPanel");
const loadTogether = () => import("@/features/rooms/TogetherPanel");
const loadMusic = () => import("./panels/MusicPanel");
const loadScenes = () => import("./panels/ScenesPanel");
const loadSounds = () => import("./panels/SoundsPanel");
const loadLibrary = () => import("@/features/library/LibraryPanel");
const CompanionSheet = lazy(() => loadCompanion().then((m) => ({ default: m.CompanionSheet })));
const MusicPanel = lazy(() => loadMusic().then((m) => ({ default: m.MusicPanel })));
const ScenesPanel = lazy(() => loadScenes().then((m) => ({ default: m.ScenesPanel })));
const SoundsPanel = lazy(() => loadSounds().then((m) => ({ default: m.SoundsPanel })));
const TasksPanel = lazy(() => loadTasks().then((m) => ({ default: m.TasksPanel })));
const TogetherPanel = lazy(() => loadTogether().then((m) => ({ default: m.TogetherPanel })));
const LibraryPanel = lazy(() => loadLibrary().then((m) => ({ default: m.LibraryPanel })));
const JobWatcher = lazy(() => import("@/features/library/Jobs").then((m) => ({ default: m.JobWatcher })));
const ReminderWatcher = lazy(() => import("@/features/library/Jobs").then((m) => ({ default: m.ReminderWatcher })));
const StudyDocViewer = lazy(() => import("@/features/library/StudyDoc").then((m) => ({ default: m.StudyDocViewer })));

function SignedInOnly({ children }: { children: React.ReactNode }) {
  return useSessionUser((s) => !!s.user) ? children : null;
}

/** The note / pack / quiz viewer, loaded the first time something is opened. */
function StudyDocMount() {
  const open = useStudyDoc((s) => !!s.id);
  const [seen, setSeen] = useState(false);
  if (open && !seen) setSeen(true);
  return seen ? (
    <Suspense fallback={null}>
      <StudyDocViewer />
    </Suspense>
  ) : null;
}

const PRELOAD: Partial<Record<Panel, () => Promise<unknown>>> = {
  tasks: loadTasks,
  together: loadTogether,
  companion: loadCompanion,
  library: loadLibrary,
  music: loadMusic,
  scenes: loadScenes,
  sounds: loadSounds,
};
const preloadAll = () => {
  const settle = (p: Promise<unknown>) =>
    p.then(
      () => {},
      () => {},
    );
  // the clock faces' webfonts are fetched when first drawn; draw them once, out of sight, so the settings previews work offline
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none";
  probe.innerHTML = ["pixel", "sono", "geist", "courier", "wenkai"].map((f) => `<span class="font-clock-${f}">0</span><b class="font-clock-${f}">0</b>`).join("") + '<span class="font-mono">0</span>';
  document.body.appendChild(probe);
  const fonts = new Promise<void>((done) => requestAnimationFrame(() => settle(document.fonts.ready).then(done)));
  void Promise.all([
    ...Object.values(PRELOAD).map((f) => settle(f())),
    preloadDialogs(),
    // code that sign-out and export import on demand: it must already be here when the network is gone
    settle(Promise.all([import("@/lib/scenes/sync"), import("@/lib/scenes/local-db"), import("@/lib/db/export-local")])),
    fonts,
  ]).then(() => {
    probe.remove();
    // everything the room may open later is here (or failed to come): from now on it works offline. Tests wait on this.
    document.documentElement.dataset.preloaded = "";
  });
};

/**
 * The lazy panels (markdown, katex, shiki, drag-and-drop … ~0.7 MB) stay out of the first load: a panel's code is
 * fetched when its button is hovered, focused or touched, on the first key press (the hotkeys open them), and
 * otherwise on idle a couple of seconds after the room has appeared (offline use after the first load depends on it). Opening one is instant either way.
 */
function usePreloadPanels() {
  useEffect(() => {
    let timer = 0;
    let idle = 0;
    const go = () => {
      off();
      preloadAll();
    };
    const off = () => {
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback?.(idle);
      window.removeEventListener("keydown", go, true);
      window.removeEventListener("load", arm);
    };
    const arm = () => {
      timer = window.setTimeout(() => {
        if ("requestIdleCallback" in window) idle = window.requestIdleCallback(go, { timeout: 4000 });
        else go();
      }, 2500);
    };
    window.addEventListener("keydown", go, true);
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm);
    return off;
  }, []);
}

/*
 * Every floating control is a YunUI Toolbar (44px pill) of ToolbarItems (36px
 * round): tools bottom-left, modes + room actions bottom-right, and on phones
 * modes + settings move to the top. One shape, one height, one set of states.
 */

const TOOLS: { id: Panel; icon: typeof ListChecks; key: string }[] = [
  { id: "tasks", icon: ListChecks, key: "T" },
  { id: "library", icon: FolderOpen, key: "L" },
  { id: "sounds", icon: AudioLines, key: "S" },
  { id: "music", icon: Music2, key: "M" },
  { id: "scenes", icon: ImageIcon, key: "G" },
  { id: "together", icon: Users, key: "R" },
  { id: "companion", icon: Sparkles, key: "A" },
];

const MODES: { value: Mode; icon: typeof House; key: string }[] = [
  { value: "home", icon: House, key: "1" },
  { value: "focus", icon: Timer, key: "2" },
  { value: "ambient", icon: Cloud, key: "3" },
  { value: "desk", icon: LayoutGrid, key: "4" },
];

export function Dock() {
  usePreloadPanels();
  const t = useTranslations("room");
  // the two bottom bars share one row: with the mode names spelled out they need about 1000px, so
  // narrower windows (tablets) show the mode icons alone, as the phone's top bar does
  const wide = useMedia("(min-width: 1100px)");
  return (
    <>
      <ToolBar />
      <Toolbar label={t("bar.modes")} className="nook-ui nook-bar right-[var(--edge)] max-sm:hidden">
        <Modes labelled={wide} />
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Streak />
        <WidgetsItem />
        <AccountItem />
        <SettingsItem />
        <FullscreenItem />
      </Toolbar>
      <Toolbar label={t("bar.modes")} className="nook-ui absolute top-[var(--bar-top)] right-4 sm:hidden">
        <Modes />
        <Separator orientation="vertical" className="mx-0.5 h-5" />
        <AccountItem />
        <SettingsItem />
      </Toolbar>
    </>
  );
}

function ToolBar() {
  const panel = useRoomUi((s) => s.panel);
  const together = useRoomLive((s) => s.room?.members.length ?? 0);
  const barRef = useRef<HTMLDivElement>(null);
  const tr = useTranslations("room");
  return (
    <>
      <Toolbar ref={barRef} label={tr("bar.tools")} className="nook-ui nook-bar left-[var(--edge)] max-sm:left-1/2 max-sm:-translate-x-1/2">
        {TOOLS.map((t) => (
          <span key={t.id} className="relative" onPointerEnter={() => void PRELOAD[t.id]?.()} onFocus={() => void PRELOAD[t.id]?.()} onTouchStart={() => void PRELOAD[t.id]?.()}>
            <ToolbarItem
              label={tr("withKey", { label: tr(`tools.${t.id}`), key: t.key })}
              icon={<t.icon />}
              aria-expanded={panel === t.id}
              aria-controls={t.id === "companion" ? "nook-companion" : "nook-panel"}
              pressed={panel === t.id}
              onClick={() => useRoomUi.getState().togglePanel(t.id)}
            />
            {t.id === "companion" && <NudgeBubble />}
            {t.id === "together" && together > 0 && (
              <Badge variant="success" className="pointer-events-none absolute -top-1 -right-1 h-4 min-w-4 justify-center px-1 text-[10px]">
                {together}
              </Badge>
            )}
          </span>
        ))}
      </Toolbar>
      <PanelCard barRef={barRef} />
      <StudyDocMount />
      <SignedInOnly>
        <Suspense fallback={null}>
          <JobWatcher />
          <ReminderWatcher />
        </Suspense>
      </SignedInOnly>
      {panel === "companion" && (
        <Suspense fallback={null}>
          <CompanionSheet />
        </Suspense>
      )}
    </>
  );
}

function PanelBody({ id }: { id: Panel }) {
  switch (id) {
    case "scenes":
      return <ScenesPanel />;
    case "together":
      return <TogetherPanel />;
    case "tasks":
      return <TasksPanel />;
    case "library":
      return <LibraryPanel />;
    case "sounds":
      return <SoundsPanel />;
    case "music":
      return <MusicPanel />;
  }
}

/**
 * The tool panels share one card pinned above the toolbar. Its bottom edge never
 * moves, so a taller panel grows upward and a shorter one settles down — no
 * re-positioning each frame (the old popover chased its own height and stuttered).
 *
 * A switch happens inside a transition: if the next panel's code is still
 * loading, the current one stays put until it's ready, so the card never
 * collapses to an empty strip and grows back.
 */
function PanelCard({ barRef }: { barRef: React.RefObject<HTMLDivElement | null> }) {
  // the companion has its own full-height sheet on the right
  const panel = useRoomUi((s) => (s.panel === "companion" ? null : s.panel));
  const tr = useTranslations("room");
  // the last panel stays while the card plays its closing animation
  const [last, setLast] = useState<Panel | null>(panel);
  const [gone, setGone] = useState(panel === null);
  if (panel !== null && panel !== last) setLast(panel);
  if (panel !== null && gone) setGone(false);
  // a deferred switch: if the next panel's code is still loading, the current one stays
  const shown = useDeferredValue(last);
  const phase = panel ? "in" : gone ? null : "out";
  const cardRef = useRef<HTMLDivElement | null>(null);
  // the card's height, for the player that sits above it. Tracks whichever card
  // element is mounted right now (quick open/close remounts it), set synchronously
  // on mount so the player never lifts by a stale height.
  const roRef = useRef<ResizeObserver | null>(null);
  const setCard = useCallback((el: HTMLDivElement | null) => {
    cardRef.current = el;
    roRef.current?.disconnect();
    const root = document.documentElement;
    if (!el) return;
    const put = () => root.style.setProperty("--panel-h", `${el.offsetHeight}px`);
    put();
    roRef.current = new ResizeObserver(put);
    roRef.current.observe(el);
  }, []);
  useEffect(() => () => roRef.current?.disconnect(), []);
  // the closing animation's end unmounts it; when no animation runs (reduced motion, a skipped or cut-off
  // animation) that event never comes and an invisible card stayed in the page, so a timer stands in
  useEffect(() => {
    if (phase !== "out") return;
    const t = window.setTimeout(() => setGone(true), 300);
    return () => window.clearTimeout(t);
  }, [phase]);

  // outside press / Escape close it; presses on the toolbar toggle panels themselves
  useEffect(() => {
    if (!panel) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (cardRef.current?.contains(t) || barRef.current?.contains(t)) return;
      // menus, dialogs and toasts opened from inside the panel live in portals
      if (inFloatingLayer(t)) return;
      useRoomUi.getState().openPanel(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing) useRoomUi.getState().openPanel(null);
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [panel, barRef]);

  if (!shown || !phase) return null;
  const label = tr(`tools.${shown}`);
  return (
    <div
      ref={setCard}
      id="nook-panel"
      role="region"
      aria-label={label}
      data-state={phase === "in" ? "open" : "closed"}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && phase === "out") setGone(true);
      }}
      className={cn(
        "nook-panel fixed z-40 w-[min(420px,calc(100vw-32px))] rounded-2xl border border-border bg-popover/85 p-4 text-sm text-popover-foreground shadow-lg shadow-black/5 backdrop-blur-2xl",
      )}
    >
      <AutoHeight>
        <Suspense fallback={<div className="h-40" />}>
          <div key={shown} className="nook-swap">
            <PanelBody id={shown} />
          </div>
        </Suspense>
      </AutoHeight>
    </div>
  );
}

/**
 * Animates the card's height when the panel inside changes. The first size is
 * set without a transition so opening never grows from zero; the card is
 * capped to the screen and the inside scrolls.
 */
function AutoHeight({ children }: { children: React.ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  // while the card is opening, content that loads in (lists from the database)
  // just appears at its size — growing during the entrance reads as a stutter
  const [settled, setSettled] = useState(false);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    setH(el.offsetHeight);
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    const t = setTimeout(() => setSettled(true), 400);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, []);
  return (
    // the wrapper clips while it animates; 8px of padding (taken back with a negative margin) keeps
    // slider thumbs and focus rings at the panel's edge from being cut off
    <div className="nook-autoheight -mx-2 -mb-2 px-2 pb-2" data-ready={settled} style={h === null ? undefined : { height: h + 8 }}>
      <div ref={inner}>{children}</div>
    </div>
  );
}

function Modes({ labelled = false }: { labelled?: boolean }) {
  const mode = useRoomPrefs((s) => s.mode);
  const t = useTranslations("room");
  return (
    <>
      {MODES.map((m) => (
        <ToolbarItem
          key={m.value}
          label={labelled ? t(`modes.${m.value}`) : t("withKey", { label: t(`modes.${m.value}`), key: m.key })}
          icon={<m.icon />}
          showLabel={labelled}
          pressed={mode === m.value}
          onClick={() => useRoomPrefs.getState().set({ mode: m.value })}
          tooltipSide="bottom"
        />
      ))}
    </>
  );
}

/** Signed in: your initial in a ring; signed out: a way to sign in, one click away. */
function AccountItem() {
  const user = useSessionUser((s) => s.user);
  const loaded = useSessionUser((s) => s.loaded);
  const t = useTranslations("room");
  if (!loaded) return null;
  const open = () => useRoomUi.getState().setSettings(true, "account");
  if (!user) return <ToolbarItem label={t("signIn")} icon={<CircleUserRound />} onClick={openLogin} />;
  const initial = (user.name || user.email || "?").slice(0, 1).toUpperCase();
  return (
    <ToolbarItem
      label={t("account", { name: user.name || user.email || "" })}
      icon={
        user.image ? (
          // your picture from Google etc.; the initial if there's none (a 20 px avatar from another host: next/image would only add a proxy hop)
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-5 rounded-full object-cover" />
        ) : (
          <span className="grid size-5 place-items-center rounded-full bg-[var(--nook-accent)] text-[11px] font-semibold text-white">{initial}</span>
        )
      }
      onClick={open}
    />
  );
}

/** Where people find widgets: edit mode (add, arrange, resize) is one click away. */
function WidgetsItem() {
  const editing = useWidgets((s) => s.editing);
  const t = useTranslations("room");
  return <ToolbarItem label={t("widgets")} icon={<LayoutDashboard />} pressed={editing} onClick={() => useWidgets.getState().setEditing(!editing)} />;
}

function SettingsItem() {
  const open = useRoomUi((s) => s.settings);
  const t = useTranslations("room");
  return (
    <ToolbarItem
      label={t("settings")}
      icon={<Settings2 />}
      pressed={open}
      onPointerEnter={preloadSettings}
      onFocus={preloadSettings}
      onTouchStart={preloadSettings}
      onClick={() => useRoomUi.getState().setSettings(true)}
    />
  );
}

function Streak() {
  const today = studyDay(useNow(60_000)); // a room left open overnight moves on to the new day
  const sessions = useLiveQuery(
    () =>
      getDb()
        .sessions.where("startedAt")
        .above(Date.now() - 400 * 86_400_000)
        .toArray(),
    [],
  );
  const rest = useRoomPrefs((s) => s.restDaysPerWeek);
  const n = useMemo(() => streak(minutesByDay((sessions ?? []).filter((s) => !s.deletedAt)), today, rest), [sessions, today, rest]);
  const t = useTranslations("room");
  if (n === 0) return null;
  return (
    <ToolbarItem label={t("streak", { n })} icon={<Flame className="text-warning" />} onClick={() => useRoomUi.getState().setSettings(true, "stats")}>
      <span className="tabular-nums">{n}</span>
    </ToolbarItem>
  );
}

function FullscreenItem() {
  const { supported, active, toggle } = useFullscreen();
  const t = useTranslations("room");
  if (!supported) return null;
  return <ToolbarItem label={active ? t("exitFullscreen") : t("fullscreen")} icon={active ? <Minimize /> : <Maximize />} onClick={toggle} />;
}
