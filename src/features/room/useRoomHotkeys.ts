"use client";

import { useWidgets } from "@/features/widgets/store";
import { useEffect } from "react";
import { toggleSound } from "@/features/mixer/actions";
import { useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { useRoomPrefs, useRoomUi, type Mode } from "./store";
import { cycleClockStyle } from "./clock/BigClock";
import { toggleFullscreen } from "./useFullscreen";

const MODES: Mode[] = ["home", "focus", "ambient", "desk"];

function typing(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest("[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[data-yunui-floating]"));
}

/** Room shortcuts. Escape is left to the YunUI surfaces (popover, sheet, palette). */
export function useRoomHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.documentElement.dataset.locked) return; // 專注鎖定: the room's shortcuts are off too
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useRoomUi.getState().setPalette(!useRoomUi.getState().palette);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      // a key held down is one press (T held flipped its panel open and shut); only the arrows go on
      if (e.repeat && !e.key.startsWith("Arrow")) return;
      const ui = useRoomUi.getState();
      switch (e.key) {
        case " ": {
          if ((e.target as HTMLElement)?.closest("button")) return; // let buttons click
          e.preventDefault();
          if (useTimer.getState().status !== "running" && useRoomPrefs.getState().mode === "home") useRoomPrefs.getState().set({ mode: "focus" });
          timer.toggle();
          return;
        }
        case "1":
        case "2":
        case "3":
        case "4":
          useRoomPrefs.getState().set({ mode: MODES[Number(e.key) - 1] });
          return;
        case "ArrowLeft":
        case "ArrowRight":
          if (useRoomPrefs.getState().mode !== "home" || (e.target as HTMLElement)?.closest("[role=toolbar],[role=radiogroup],[role=tablist]")) return;
          cycleClockStyle(e.key === "ArrowRight" ? 1 : -1);
          return;
        case "g":
        case "G":
          ui.togglePanel("scenes");
          return;
        case "a":
        case "A":
          ui.togglePanel("companion");
          return;
        case "r":
        case "R":
          ui.togglePanel("together");
          return;
        case "t":
        case "T":
          ui.togglePanel("tasks");
          return;
        case "l":
        case "L":
          ui.togglePanel("library");
          return;
        case "s":
        case "S":
          ui.togglePanel("sounds");
          return;
        case "m":
        case "M":
          ui.togglePanel("music");
          return;
        case "f":
        case "F":
          toggleFullscreen();
          return;
        case "w":
        case "W":
          useWidgets.getState().setEditing(!useWidgets.getState().editing);
          return;
        case "x":
        case "X":
          toggleSound();
          return;
        case "?":
          useRoomUi.setState({ shortcuts: true, panel: null, settings: false, palette: false });
          break;
        case ",":
          ui.setSettings(true);
          return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
