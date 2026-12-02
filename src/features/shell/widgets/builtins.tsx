"use client";

import dynamic from "next/dynamic";
import { BarChart3, ImageIcon, ListTodo, SlidersHorizontal, Timer } from "lucide-react";
import { MixerWidget } from "@/features/mixer/MixerWidget";
import { TimerWidget } from "@/features/timer/ui/TimerWidget";
import { registerWidget } from "./registry";
import { SceneWidget } from "./SceneWidget";

const Loading = () => <div className="h-24 animate-pulse rounded-xl bg-white/5" />;
const TasksPanel = dynamic(() => import("@/features/tasks").then((m) => m.TasksPanel), { ssr: false, loading: Loading });
const StatsPanel = dynamic(() => import("@/features/stats").then((m) => m.StatsPanel), { ssr: false, loading: Loading });

let done = false;
/** Registration order = dock order = hotkeys 1..5. Exams is NOT a widget: it is a pill near the clock. */
export function registerBuiltinWidgets() {
  if (done) return;
  done = true;
  registerWidget({ id: "timer", title: "番茄鐘", icon: Timer, defaultOpen: true, defaultPos: { left: 24, top: 176 }, width: 320, hotkey: "1", render: () => <TimerWidget /> });
  registerWidget({ id: "mixer", title: "環境音", icon: SlidersHorizontal, defaultOpen: true, defaultPos: { right: 24, top: 176 }, width: 340, hotkey: "2", render: () => <MixerWidget /> });
  registerWidget({ id: "tasks", title: "待辦", icon: ListTodo, defaultOpen: false, defaultPos: { left: 360, bottom: 104 }, width: 340, hotkey: "3", render: () => <TasksPanel /> });
  registerWidget({ id: "stats", title: "統計", icon: BarChart3, defaultOpen: false, defaultPos: { left: 24, bottom: 104 }, width: 360, hotkey: "4", render: () => <StatsPanel /> });
  registerWidget({ id: "scene", title: "場景", icon: ImageIcon, defaultOpen: false, defaultPos: { right: 384, top: 176 }, width: 340, hotkey: "5", render: () => <SceneWidget /> });
}
