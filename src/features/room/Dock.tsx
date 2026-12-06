"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AudioLines, Cloud, Flame, House, Image as ImageIcon, ListChecks, Maximize, Minimize, Music2, Settings2, Sparkles, Timer, Users } from "lucide-react";
import { Badge, Popover, PopoverAnchor, PopoverContent, Separator, Toolbar, ToolbarItem } from "@yuhuanowo/yunui";
import { minutesByDay, streak } from "@/features/stats/aggregate";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import dynamic from "next/dynamic";
import { useRoomLive } from "@/features/rooms/store";
import { MusicPanel } from "./panels/MusicPanel";
import { ScenesPanel } from "./panels/ScenesPanel";
import { SoundsPanel } from "./panels/SoundsPanel";
import { useRoomPrefs, useRoomUi, type Mode, type Panel } from "./store";
import { useFullscreen } from "./useFullscreen";

// rarely opened panels (chat UI, rooms) load on first open, not with the room
const loadCompanion = () => import("@/features/agent/CompanionPanel");
// tasks pull in dnd-kit for drag-to-reorder
const loadTasks = () => import("./panels/TasksPanel");
const loadTogether = () => import("@/features/rooms/TogetherPanel");
const CompanionPanel = dynamic(() => loadCompanion().then((m) => m.CompanionPanel), { ssr: false });
const TasksPanel = dynamic(() => loadTasks().then((m) => m.TasksPanel), { ssr: false });
const TogetherPanel = dynamic(() => loadTogether().then((m) => m.TogetherPanel), { ssr: false });

/** Fetch the lazy panels once the room is idle, so the first open never shows an empty box. */
function usePreloadPanels() {
  useEffect(() => {
    const go = () => void Promise.all([loadTasks(), loadTogether(), loadCompanion()]).catch(() => {});
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(go, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(go, 2500);
    return () => clearTimeout(t);
  }, []);
}

/*
 * Every floating control is a YunUI Toolbar (44px pill) of ToolbarItems (36px
 * round): tools bottom-left, modes + room actions bottom-right, and on phones
 * modes + settings move to the top. One shape, one height, one set of states.
 */

const TOOLS: { id: Panel; label: string; icon: typeof ListChecks; key: string }[] = [
  { id: "tasks", label: "任務", icon: ListChecks, key: "T" },
  { id: "sounds", label: "音景", icon: AudioLines, key: "S" },
  { id: "music", label: "音樂", icon: Music2, key: "M" },
  { id: "scenes", label: "場景", icon: ImageIcon, key: "G" },
  { id: "together", label: "一起讀", icon: Users, key: "R" },
  { id: "companion", label: "讀書夥伴", icon: Sparkles, key: "A" },
];

const MODES: { value: Mode; label: string; icon: typeof House; key: string }[] = [
  { value: "home", label: "時鐘", icon: House, key: "1" },
  { value: "focus", label: "專注", icon: Timer, key: "2" },
  { value: "ambient", label: "氛圍", icon: Cloud, key: "3" },
];

export function Dock() {
  usePreloadPanels();
  return (
    <>
      <ToolBar />
      <Toolbar label="模式與設定" className="nook-ui nook-bar right-[var(--edge)] max-sm:hidden">
        <Modes labelled />
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Streak />
        <SettingsItem />
        <FullscreenItem />
      </Toolbar>
      <Toolbar label="模式與設定" className="nook-ui absolute top-[calc(12px+env(safe-area-inset-top,0px))] right-4 sm:hidden">
        <Modes />
        <Separator orientation="vertical" className="mx-0.5 h-5" />
        <SettingsItem />
      </Toolbar>
    </>
  );
}

function ToolBar() {
  const panel = useRoomUi((s) => s.panel);
  const together = useRoomLive((s) => s.room?.members.length ?? 0);
  const barRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Panel | null>(panel);
  if (panel !== null && panel !== shown) setShown(panel);
  return (
    <Popover open={panel !== null} onOpenChange={(o) => !o && useRoomUi.getState().openPanel(null)}>
      <PopoverAnchor asChild>
        <Toolbar ref={barRef} label="工具" className="nook-ui nook-bar left-[var(--edge)] max-sm:left-1/2 max-sm:-translate-x-1/2">
          {TOOLS.map((t) => (
            <span key={t.id} className="relative">
              <ToolbarItem
                label={`${t.label}（${t.key}）`}
                icon={<t.icon />}
                aria-expanded={panel === t.id}
                pressed={panel === t.id}
                onClick={() => useRoomUi.getState().togglePanel(t.id)}
              />
              {t.id === "together" && together > 0 && (
                <Badge variant="success" className="pointer-events-none absolute -top-1 -right-1 h-4 min-w-4 justify-center px-1 text-[10px]">
                  {together}
                </Badge>
              )}
            </span>
          ))}
        </Toolbar>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={10}
        collisionPadding={16}
        // clicks on the bar itself toggle panels; don't count them as "outside"
        onInteractOutside={(e) => {
          if (barRef.current?.contains(e.target as Node)) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && useRoomUi.getState().panel === null) setShown(null);
        }}
        className="nook-pop w-[min(420px,calc(100vw-32px))] p-4"
      >
        <AutoHeight>
          {/* the last panel stays rendered while the popover plays its closing animation */}
          <div key={shown ?? "none"} className="nook-swap">
            {shown === "scenes" && <ScenesPanel />}
            {shown === "together" && <TogetherPanel />}
            {shown === "companion" && <CompanionPanel />}
            {shown === "tasks" && <TasksPanel />}
            {shown === "sounds" && <SoundsPanel />}
            {shown === "music" && <MusicPanel />}
          </div>
        </AutoHeight>
      </PopoverContent>
    </Popover>
  );
}

/** Animates the popover's height when the panel inside changes, instead of jumping. */
function AutoHeight({ children }: { children: React.ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    setH(el.offsetHeight);
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="nook-autoheight" style={h === null ? undefined : { height: h }}>
      <div ref={inner}>{children}</div>
    </div>
  );
}

function Modes({ labelled = false }: { labelled?: boolean }) {
  const mode = useRoomPrefs((s) => s.mode);
  return (
    <>
      {MODES.map((m) => (
        <ToolbarItem
          key={m.value}
          label={labelled ? m.label : `${m.label}（${m.key}）`}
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

function SettingsItem() {
  const open = useRoomUi((s) => s.settings);
  return <ToolbarItem label="設定（,）" icon={<Settings2 />} pressed={open} onClick={() => useRoomUi.getState().setSettings(true)} />;
}

function Streak() {
  const today = dayKey(Date.now());
  const sessions = useLiveQuery(() => getDb().sessions.where("startedAt").above(Date.now() - 400 * 86_400_000).toArray(), []);
  const n = useMemo(() => streak(minutesByDay((sessions ?? []).filter((s) => !s.deletedAt)), today), [sessions, today]);
  if (n === 0) return null;
  return (
    <ToolbarItem label={`已連續 ${n} 天專注`} icon={<Flame className="text-warning" />} onClick={() => useRoomUi.getState().setSettings(true, "stats")}>
      <span className="tabular-nums">{n}</span>
    </ToolbarItem>
  );
}

function FullscreenItem() {
  const { supported, active, toggle } = useFullscreen();
  if (!supported) return null;
  return <ToolbarItem label={active ? "離開全螢幕（F）" : "全螢幕（F）"} icon={active ? <Minimize /> : <Maximize />} onClick={toggle} />;
}
