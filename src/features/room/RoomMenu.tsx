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
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { Cloud, Command, House, Lock, LayoutDashboard, LayoutGrid, Maximize, Minimize, Pause, Play, Settings2, Timer } from "lucide-react";
import { useTimer } from "@/features/timer/store";
import { engageLock } from "@/features/focus/lock";
import { timer } from "@/features/rooms/timer";
import { useWidgets } from "@/features/widgets/store";
import { useRoomPrefs, useRoomUi, type Mode, type PlayerStyle } from "./store";
import { toggleFullscreen } from "./useFullscreen";
import { useTranslations } from "next-intl";

/** the floating music player's shapes, switched right on the player (right-click) */
export function usePlayerShapes(): { value: PlayerStyle; label: string }[] {
  const t = useTranslations("settings");
  return (["pill", "card", "bar", "disc"] as const).map((value) => ({ value, label: t(`look.players.${value}.name`) }));
}

const MODES: { value: Mode; key: string; icon: typeof House }[] = [
  { value: "home", key: "1", icon: House },
  { value: "focus", key: "2", icon: Timer },
  { value: "ambient", key: "3", icon: Cloud },
  { value: "desk", key: "4", icon: LayoutGrid },
];

/* every row: a small icon tile, then the words and the shortcut. The radio rows keep their dot in the
   left gutter, so a plain row starts where they do (pl-8) and all the tiles line up in one column. */
const ROW = "gap-2.5 pl-8";
const Tile = ({ icon: Icon }: { icon: typeof House }) => (
  <IconTile size={20}>
    <Icon />
  </IconTile>
);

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
  const t = useTranslations("room");
  const tl = useTranslations("lock");
  const shapes = usePlayerShapes();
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
      <DropdownMenuContent align="start" className="nook-roommenu w-60">
        {onPlayer && (
          <>
            <DropdownMenuLabel className={ROW}>{t("menu.player")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={playerStyle} onValueChange={(v) => useRoomPrefs.getState().set({ playerStyle: v as PlayerStyle })}>
              {shapes.map((x) => (
                <DropdownMenuRadioItem key={x.value} value={x.value} className="gap-2.5">
                  {x.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem className={ROW} onSelect={() => timer.toggle()}>
          <Tile icon={running ? Pause : Play} />
          {running ? t("menu.pauseTimer") : t("menu.startFocus")}
          <DropdownMenuShortcut>Space</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem className={ROW} onSelect={() => void engageLock()}>
          <Tile icon={Lock} />
          {tl("lockAction")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className={ROW}>{t("menu.pages")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={mode} onValueChange={(v) => useRoomPrefs.getState().set({ mode: v as Mode })}>
          {MODES.map((m) => (
            <DropdownMenuRadioItem key={m.value} value={m.value} className="gap-2.5">
              <Tile icon={m.icon} />
              {t(`modes.${m.value}`)}
              <DropdownMenuShortcut>{m.key}</DropdownMenuShortcut>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ROW} onSelect={() => useWidgets.getState().setEditing(true)}>
          <Tile icon={LayoutDashboard} />
          {t("menu.editWidgets")}
          <DropdownMenuShortcut>W</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem className={ROW} onSelect={toggleFullscreen}>
          <Tile icon={fullscreen ? Minimize : Maximize} />
          {fullscreen ? t("menu.exitFullscreen") : t("menu.fullscreen")}
          <DropdownMenuShortcut>F</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem className={ROW} onSelect={() => ui().setSettings(true)}>
          <Tile icon={Settings2} />
          {t("menu.settings")}
        </DropdownMenuItem>
        <DropdownMenuItem className={ROW} onSelect={() => ui().setPalette(true)}>
          <Tile icon={Command} />
          {t("menu.commands")}
          <DropdownMenuShortcut>⌘K</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
