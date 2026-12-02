"use client";

import {
  Coffee, DoorOpen, Expand, HelpCircle, Lamp, LayoutGrid, Pause, Play, RefreshCw, RotateCcw, SkipForward, Volume2, Waves,
} from "lucide-react";
import { useBridge } from "@/engines/bridge/store";
import { applyPreset, toggleSound } from "@/features/mixer/actions";
import { BUILTIN_PRESETS } from "@/features/mixer/sounds";
import { useTimer } from "@/features/timer/store";
import { startTimer, toggleTimer } from "@/features/timer/ui/actions";
import { toggleFullscreen } from "../actions";
import { usePrefs, useUi } from "../store";
import { listWidgets } from "../widgets/registry";
import { toggleWidget } from "../widgets/store";
import { registerCommand } from "./registry";

let done = false;

/** Call after widgets are registered (widget commands read the registry). */
export function registerBuiltinCommands() {
  if (done) return;
  done = true;
  const timer = () => useTimer.getState();
  const bridge = () => useBridge.getState();

  registerCommand({ id: "timer.toggle", title: "開始 / 暫停計時", keywords: ["番茄鐘", "pomodoro", "start", "pause"], shortcut: "Space", group: "計時", icon: Play, run: toggleTimer });
  registerCommand({ id: "timer.start", title: "開始計時", keywords: ["start"], group: "計時", icon: Play, run: startTimer });
  registerCommand({ id: "timer.pause", title: "暫停計時", keywords: ["pause"], group: "計時", icon: Pause, run: () => timer().pause() });
  registerCommand({ id: "timer.reset", title: "重設計時", keywords: ["reset"], shortcut: "R", group: "計時", icon: RotateCcw, run: () => timer().reset() });
  registerCommand({ id: "timer.skip", title: "跳到下一階段", keywords: ["skip"], shortcut: "S", group: "計時", icon: SkipForward, run: () => timer().skip() });

  registerCommand({ id: "sound.toggle", title: "開關環境音", keywords: ["sound", "mute", "聲音"], shortcut: "M", group: "聲音", icon: Volume2, run: toggleSound });
  for (const p of BUILTIN_PRESETS)
    registerCommand({ id: `preset.${p.id}`, title: `混音：${p.name}`, keywords: ["preset", "預設", p.name], group: "聲音", icon: Waves, run: () => applyPreset(p) });
  registerCommand({ id: "window.toggle", title: "開 / 關窗戶", keywords: ["window", "窗"], shortcut: "W", group: "場景", icon: DoorOpen, run: () => bridge().toggleWindow() });
  registerCommand({ id: "lamp.toggle", title: "開 / 關檯燈", keywords: ["lamp", "燈"], shortcut: "L", group: "場景", icon: Lamp, run: () => bridge().toggleLamp() });
  registerCommand({ id: "sync.live", title: "天空同步現實", keywords: ["live", "sync"], group: "場景", icon: RefreshCw, run: () => bridge().setSyncMode("live") });
  registerCommand({ id: "sync.locked", title: "固定天空與天氣", keywords: ["locked", "lock"], group: "場景", icon: Coffee, run: () => bridge().setSyncMode("locked") });

  registerCommand({
    id: "layout.toggle",
    title: "切換版面（自由 / 整齊 dock）",
    keywords: ["layout", "dock", "版面"],
    group: "介面",
    icon: LayoutGrid,
    run: () => usePrefs.getState().set({ layout: usePrefs.getState().layout === "free" ? "dock" : "free" }),
  });
  registerCommand({ id: "fullscreen", title: "全螢幕", keywords: ["fullscreen"], shortcut: "F", group: "介面", icon: Expand, run: toggleFullscreen });
  registerCommand({ id: "help", title: "快速鍵說明", keywords: ["help", "shortcuts", "?"], shortcut: "?", group: "介面", icon: HelpCircle, run: () => useUi.getState().setHelp(!useUi.getState().helpOpen) });

  listWidgets().forEach((w, i) =>
    registerCommand({
      id: `widget.${w.id}`,
      title: `開關「${w.title}」`,
      keywords: ["widget", w.id],
      shortcut: w.hotkey ?? String(i + 1),
      group: "視窗",
      icon: w.icon,
      run: () => toggleWidget(w.id),
    }),
  );
}
