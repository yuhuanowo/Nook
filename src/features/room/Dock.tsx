"use client";

import { useMemo, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AudioLines, Cloud, Flame, House, Image as ImageIcon, ListChecks, Maximize, Minimize, Music2, Settings2, Sparkles, Timer, Users } from "lucide-react";
import { Badge, Button, IconButton, Popover, PopoverAnchor, PopoverContent, Tabs, TabsList, TabsTrigger, cn } from "@yuhuanowo/yunui";
import { minutesByDay, streak } from "@/features/stats/aggregate";
import { getDb } from "@/lib/db/local";
import { dayKey } from "@/lib/db/types";
import { CompanionPanel } from "@/features/agent/CompanionPanel";
import { TogetherPanel } from "@/features/rooms/TogetherPanel";
import { useRoomLive } from "@/features/rooms/store";
import { MusicPanel } from "./panels/MusicPanel";
import { ScenesPanel } from "./panels/ScenesPanel";
import { SoundsPanel } from "./panels/SoundsPanel";
import { TasksPanel } from "./panels/TasksPanel";
import { useRoomPrefs, useRoomUi, type Mode, type Panel } from "./store";
import { useFullscreen } from "./useFullscreen";

const TOOLS: { id: Panel; label: string; icon: typeof ListChecks; key: string }[] = [
  { id: "tasks", label: "任務", icon: ListChecks, key: "T" },
  { id: "sounds", label: "音景", icon: AudioLines, key: "S" },
  { id: "music", label: "音樂", icon: Music2, key: "M" },
  { id: "scenes", label: "場景", icon: ImageIcon, key: "G" },
  { id: "together", label: "一起讀", icon: Users, key: "R" },
  { id: "companion", label: "讀書夥伴", icon: Sparkles, key: "A" },
];

const MODES: { value: Mode; label: string; icon: typeof House }[] = [
  { value: "home", label: "時鐘", icon: House },
  { value: "focus", label: "專注", icon: Timer },
  { value: "ambient", label: "氛圍", icon: Cloud },
];

/** Selected look for an IconButton that toggles a panel (YunUI's hover state, held). */
const PRESSED = "bg-muted text-foreground";
/** The floating container YunUI's Navbar uses (bg-background/80, blur, hairline, full round). */
export const BAR = "border border-border bg-background/80 shadow-md backdrop-blur-xl";

export function Dock() {
  return (
    <>
      <ToolBar />
      <div className="nook-ui nook-bar right-[var(--edge)] gap-2 p-0 max-sm:hidden">
        <ModeSwitch />
        <div className={cn("flex items-center gap-0.5 rounded-full p-1", BAR)}>
          <Streak />
          <SettingsButton />
          <FullscreenButton />
        </div>
      </div>
      {/* phones: mode switch and settings move to the top bar */}
      <div className="nook-ui absolute top-[calc(12px+env(safe-area-inset-top,0px))] right-4 flex items-center gap-1 sm:hidden">
        <ModeSwitch compact />
        <div className={cn("rounded-full p-0.5", BAR)}>
          <SettingsButton />
        </div>
      </div>
    </>
  );
}

function ToolBar() {
  const panel = useRoomUi((s) => s.panel);
  const together = useRoomLive((s) => s.room?.members.length ?? 0);
  const barRef = useRef<HTMLDivElement>(null);
  return (
    <Popover open={panel !== null} onOpenChange={(o) => !o && useRoomUi.getState().openPanel(null)}>
      <PopoverAnchor asChild>
        <div ref={barRef} className={cn("nook-ui nook-bar left-[var(--edge)] max-sm:left-1/2 max-sm:-translate-x-1/2", BAR)}>
          {TOOLS.map((t) => (
            <span key={t.id} className="relative">
              <IconButton
                label={`${t.label}（${t.key}）`}
                icon={<t.icon className="size-[18px]" />}
                aria-expanded={panel === t.id}
                onClick={() => useRoomUi.getState().togglePanel(t.id)}
                className={cn("rounded-full p-2.5", panel === t.id && PRESSED)}
              />
              {t.id === "together" && together > 0 && (
                <Badge variant="success" className="pointer-events-none absolute -top-1 -right-1 h-4 min-w-4 justify-center px-1 text-[10px]">
                  {together}
                </Badge>
              )}
            </span>
          ))}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={12}
        collisionPadding={16}
        // clicks on the bar itself toggle panels; don't count them as "outside"
        onInteractOutside={(e) => {
          if (barRef.current?.contains(e.target as Node)) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[min(420px,calc(100vw-32px))] p-4 transition-[height] duration-200"
      >
        <div key={panel} className="nook-swap">
          {panel === "scenes" && <ScenesPanel />}
          {panel === "together" && <TogetherPanel />}
          {panel === "companion" && <CompanionPanel />}
          {panel === "tasks" && <TasksPanel />}
          {panel === "sounds" && <SoundsPanel />}
          {panel === "music" && <MusicPanel />}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ModeSwitch({ compact = false }: { compact?: boolean }) {
  const mode = useRoomPrefs((s) => s.mode);
  return (
    <Tabs value={mode} onValueChange={(m) => useRoomPrefs.getState().set({ mode: m as Mode })}>
      <TabsList aria-label="模式" className={cn("shadow-md backdrop-blur-xl", compact && "h-9")}>
        {MODES.map((m) => (
          <TabsTrigger key={m.value} value={m.value} aria-label={m.label} title={m.label} className={cn(compact && "px-2.5 py-1.5")}>
            <m.icon className="size-4" />
            {!compact && m.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

function SettingsButton() {
  const open = useRoomUi((s) => s.settings);
  return (
    <IconButton
      label="設定（,）"
      icon={<Settings2 className="size-[18px]" />}
      onClick={() => useRoomUi.getState().setSettings(true)}
      className={cn("rounded-full p-2.5", open && PRESSED)}
    />
  );
}

function Streak() {
  const today = dayKey(Date.now());
  const sessions = useLiveQuery(() => getDb().sessions.where("startedAt").above(Date.now() - 400 * 86_400_000).toArray(), []);
  const n = useMemo(() => streak(minutesByDay((sessions ?? []).filter((s) => !s.deletedAt)), today), [sessions, today]);
  if (n === 0) return null;
  return (
    <Button variant="ghost" size="sm" onClick={() => useRoomUi.getState().setSettings(true, "stats")} title={`已連續 ${n} 天專注`} className="gap-1 rounded-full px-2.5 text-warning">
      <Flame className="size-3.5" />
      {n} 天
    </Button>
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
      className="rounded-full p-2.5"
    />
  );
}
