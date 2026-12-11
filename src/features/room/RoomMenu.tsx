"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@yuhuanowo/yunui";
import { useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { useWidgets } from "@/features/widgets/store";
import { useRoomPrefs, useRoomUi, type Mode, type PlayerStyle } from "./store";
import { toggleFullscreen } from "./useFullscreen";

/** the floating music player's shapes, switched right on the player (right-click) */
export const PLAYER_SHAPES: { value: PlayerStyle; label: string }[] = [
  { value: "pill", label: "膠囊" },
  { value: "card", label: "卡片" },
  { value: "bar", label: "長條" },
  { value: "disc", label: "唱片" },
];

const MODES: { value: Mode; label: string; key: string }[] = [
  { value: "home", label: "時鐘", key: "1" },
  { value: "focus", label: "專注", key: "2" },
  { value: "ambient", label: "氛圍", key: "3" },
  { value: "desk", label: "主畫面", key: "4" },
];

/* like a macOS context menu: words and shortcuts, no icons; every row starts where the radio rows do */
const ROW = "pl-8";

/** where the browser's own menu still makes sense: editing text */
const isText = (t: EventTarget | null) => t instanceof Element && !!t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']");

const subscribeFs = (cb: () => void) => {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
};

/**
 * The room is an app, not a page: a right-click anywhere opens Nook's own menu
 * (a widget's right-click has its own, more specific one). Text fields keep the
 * browser's menu, for copy and paste.
 */
export function RoomMenu() {
  // where it opens stays put after it closes: the closing fade must not jump to a corner
  const [at, setAt] = useState({ x: 0, y: 0 });
  const [open, setOpen] = useState(false);
  // right-clicked on the music player: its shape comes first
  const [onPlayer, setOnPlayer] = useState(false);
  const mode = useRoomPrefs((s) => s.mode);
  const playerStyle = useRoomPrefs((s) => s.playerStyle);
  const running = useTimer((s) => s.status === "running");
  const fullscreen = useSyncExternalStore(
    subscribeFs,
    () => !!document.fullscreenElement,
    () => false,
  );

  useEffect(() => {
    const on = (e: MouseEvent) => {
      // a widget (or anything else) already showed its own menu
      if (e.defaultPrevented || isText(e.target)) return;
      e.preventDefault();
      setOnPlayer(e.target instanceof Element && !!e.target.closest(".nook-float"));
      setAt({ x: e.clientX, y: e.clientY });
      setOpen(true);
    };
    document.addEventListener("contextmenu", on);
    return () => document.removeEventListener("contextmenu", on);
  }, []);

  const ui = useRoomUi.getState;
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <span className="pointer-events-none fixed size-px" style={{ left: at.x, top: at.y }} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="nook-roommenu w-56">
        {onPlayer && (
          <>
            <DropdownMenuLabel className={ROW}>播放器樣式</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={playerStyle} onValueChange={(v) => useRoomPrefs.getState().set({ playerStyle: v as PlayerStyle })}>
              {PLAYER_SHAPES.map((x) => (
                <DropdownMenuRadioItem key={x.value} value={x.value}>
                  {x.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem className={ROW} onSelect={() => timer.toggle()}>
          {running ? "暫停計時" : "開始專注"}
          <DropdownMenuShortcut>Space</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className={ROW}>頁面</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={mode} onValueChange={(v) => useRoomPrefs.getState().set({ mode: v as Mode })}>
          {MODES.map((m) => (
            <DropdownMenuRadioItem key={m.value} value={m.value}>
              {m.label}
              <DropdownMenuShortcut>{m.key}</DropdownMenuShortcut>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ROW} onSelect={() => useWidgets.getState().setEditing(true)}>
          編輯小工具…
          <DropdownMenuShortcut>W</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem className={ROW} onSelect={toggleFullscreen}>
          {fullscreen ? "結束全螢幕" : "全螢幕"}
          <DropdownMenuShortcut>F</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem className={ROW} onSelect={() => ui().setSettings(true)}>
          設定…
        </DropdownMenuItem>
        <DropdownMenuItem className={ROW} onSelect={() => ui().setPalette(true)}>
          所有指令…
          <DropdownMenuShortcut>⌘K</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
