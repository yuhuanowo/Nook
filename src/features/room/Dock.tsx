"use client";

import { useMemo, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Image as ImageIcon, Sparkles, Users, AudioLines, Cloud, Flame, House, ListChecks, Maximize, Minimize, Music2, SlidersHorizontal, Timer } from "lucide-react";
import { Button, IconButton, Popover, PopoverAnchor, PopoverContent, cn } from "@yuhuanowo/yunui";
import { minutesByDay, streak } from "@/features/stats/aggregate";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { MusicPanel } from "./panels/MusicPanel";
import { ScenesPanel } from "./panels/ScenesPanel";
import { TogetherPanel } from "@/features/rooms/TogetherPanel";
import { CompanionPanel } from "@/features/agent/CompanionPanel";
import { useRoomLive } from "@/features/rooms/store";
import { SoundsPanel } from "./panels/SoundsPanel";
import { TasksPanel } from "./panels/TasksPanel";
import { useRoomPrefs, useRoomUi, type Mode, type Panel } from "./store";
import { useFullscreen } from "./useFullscreen";
import { BARE, BTN, BTN_ON, PANEL } from "./ui";

const TOOLS: { id: Panel; label: string; icon: typeof ListChecks; key: string }[] = [
  { id: "scenes", label: "場景", icon: ImageIcon, key: "G" },
  { id: "together", label: "一起讀", icon: Users, key: "R" },
  { id: "companion", label: "讀書夥伴", icon: Sparkles, key: "A" },
  { id: "tasks", label: "任務", icon: ListChecks, key: "T" },
  { id: "sounds", label: "音景", icon: AudioLines, key: "S" },
  { id: "music", label: "音樂", icon: Music2, key: "M" },
];

const MODES: { id: Mode; label: string; icon: typeof House }[] = [
  { id: "home", label: "房間", icon: House },
  { id: "focus", label: "專注", icon: Timer },
  { id: "ambient", label: "氛圍", icon: Cloud },
];

export function Dock() {
  const settingsOpen = useRoomUi((s) => s.settings);
  return (
    <>
      <ToolDock />
      <div className="nook-ui nook-dock right-[var(--edge)]">
        <Streak />
        <ModeSwitch />
        <IconButton
          label="設定"
          icon={<SlidersHorizontal className="size-[18px]" />}
          onClick={() => useRoomUi.getState().setSettings(true)}
          className={cn(BTN, "max-sm:hidden", settingsOpen && BTN_ON)}
        />
        <FullscreenButton />
      </div>
      {/* phones: the bottom row is full, settings moves to the top-right corner */}
      <IconButton
        label="設定"
        icon={<SlidersHorizontal className="size-[18px]" />}
        onClick={() => useRoomUi.getState().setSettings(true)}
        className={cn(BTN, "nook-ui absolute top-[calc(14px+env(safe-area-inset-top,0px))] right-4 sm:hidden")}
      />
    </>
  );
}

function ToolDock() {
  const panel = useRoomUi((s) => s.panel);
  const together = useRoomLive((s) => s.room?.members.length ?? 0);
  const dockRef = useRef<HTMLDivElement>(null);
  return (
    <Popover open={panel !== null} onOpenChange={(o) => !o && useRoomUi.getState().openPanel(null)}>
      <PopoverAnchor asChild>
        <div ref={dockRef} className="nook-ui nook-dock left-[var(--edge)]">
          {TOOLS.map((t) => (
            <IconButton
              key={t.id}
              label={`${t.label}（${t.key}）`}
              icon={
                <span className="relative block">
                  <t.icon className="size-[18px]" />
                  {t.id === "together" && together > 0 && (
                    <span className="absolute -top-2.5 -right-3 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--nook-accent)] px-1 text-[10px] leading-none font-bold text-[var(--nook-accent-ink)]">
                      {together}
                    </span>
                  )}
                </span>
              }
              aria-expanded={panel === t.id}
              onClick={() => useRoomUi.getState().togglePanel(t.id)}
              className={cn(BTN, panel === t.id && BTN_ON)}
            />
          ))}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={14}
        collisionPadding={16}
        // clicks on the dock itself toggle panels; don't let them count as "outside"
        onInteractOutside={(e) => {
          if (dockRef.current?.contains(e.target as Node)) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className={cn(PANEL, panel === "sounds" ? "w-[min(480px,calc(100vw-32px))]" : "w-[min(440px,calc(100vw-32px))]")}
      >
        {panel === "scenes" && <ScenesPanel />}
        {panel === "together" && <TogetherPanel />}
        {panel === "companion" && <CompanionPanel />}
        {panel === "tasks" && <TasksPanel />}
        {panel === "sounds" && <SoundsPanel />}
        {panel === "music" && <MusicPanel />}
      </PopoverContent>
    </Popover>
  );
}

/** Home / Focus / Ambient with a sliding ball (Flocus `.dash-mode`). */
function ModeSwitch() {
  const mode = useRoomPrefs((s) => s.mode);
  const i = MODES.findIndex((m) => m.id === mode);
  return (
    <div className="relative">
      <div role="radiogroup" aria-label="模式" className="nook-mode">
        <span className="nook-mode-ball" style={{ "--i": i } as React.CSSProperties} aria-hidden />
        {MODES.map((m, idx) => (
          <Button
            key={m.id}
            variant="ghost"
            role="radio"
            aria-checked={mode === m.id}
            aria-label={`${m.label}（${idx + 1}）`}
            title={`${m.label}（${idx + 1}）`}
            onClick={() => useRoomPrefs.getState().set({ mode: m.id })}
            className={cn(BARE, "nook-mode-item", mode === m.id && "is-on")}
          >
            <m.icon className="size-[18px]" />
          </Button>
        ))}
      </div>
      <p className="absolute inset-x-0 top-[calc(100%+6px)] text-center text-[13px] font-semibold text-white/90">{MODES[i]?.label}</p>
    </div>
  );
}

function Streak() {
  const today = dayKey(Date.now());
  const sessions = useLiveQuery(() => getDb().sessions.where("startedAt").above(Date.now() - 400 * 86_400_000).toArray(), []);
  const n = useMemo(() => streak(minutesByDay((sessions ?? []).filter((s) => !s.deletedAt)), today), [sessions, today]);
  return (
    <IconButton
      label={n > 0 ? `已連續 ${n} 天專注` : "今天專注一段，開始連續紀錄"}
      icon={
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <Flame className="size-[17px] text-[#ffb36b]" />
          {n}
        </span>
      }
      className={cn(BTN, "w-auto px-2.5 max-sm:hidden")}
    />
  );
}

function FullscreenButton() {
  const { supported, active, toggle } = useFullscreen();
  if (!supported) return null;
  return (
    <IconButton
      label={active ? "離開全螢幕（F）" : "全螢幕（F）"}
      icon={active ? <Minimize className="size-[18px]" /> : <Maximize className="size-[18px]" />}
      onClick={toggle}
      className={cn(BTN, "max-sm:hidden")}
    />
  );
}
