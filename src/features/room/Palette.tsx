"use client";

import { useMemo, useState } from "react";
import { AlarmClock, LayoutDashboard, LayoutGrid, CircleUserRound, Clock3, Keyboard, Image as ImageIcon, Sparkles, Users, AudioLines, Cloud, House, ListChecks, Maximize, Music2, Pause, Play, Shuffle, SkipForward, SlidersHorizontal, Timer, Volume2 } from "lucide-react";
import { CommandPalette, Kbd, type CommandPaletteItem } from "@yuhuanowo/yunui";
import { applyPreset, toggleSound } from "@/features/mixer/actions";
import { BUILTIN_PRESETS } from "@/features/mixer/sounds";
import { useTimer } from "@/features/timer/store";
import { timer } from "@/features/rooms/timer";
import { useMusic } from "@/engines/music";
import { useBridge } from "@/engines/bridge/store";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { GRADIENTS, GRADIENT_PREFIX } from "@/engines/scene/gradient/presets";
import { shuffleScene } from "@/features/scene/scenePrefs";
import { useWidgets } from "@/features/widgets/store";
import { useRoomPrefs, useRoomUi } from "./store";
import { askCompanion } from "@/features/agent/chat";
import { toggleFullscreen } from "./useFullscreen";
import { openLogin } from "@/features/account/LoginDialog";
import { useAlarms } from "@/features/alarms/store";
import { CLOCK_STYLES } from "./clock/BigClock";
import type { SettingsTab } from "./store";

const SETTINGS: { tab: SettingsTab; label: string; desc: string }[] = [
  { tab: "scene", label: "場景與天氣", desc: "天氣、地點、雨聲" },
  { tab: "clock", label: "時鐘", desc: "樣式、字體、顯示" },
  { tab: "look", label: "外觀", desc: "主色、配色組合、介面底色" },
  { tab: "alarms", label: "鬧鐘與倒數", desc: "鬧鐘、提醒、釘選的話" },
  { tab: "timer", label: "計時器", desc: "番茄鐘長度、通知" },
  { tab: "stats", label: "統計", desc: "專注紀錄" },
  { tab: "account", label: "帳號", desc: "名字、同步、Spotify" },
  { tab: "about", label: "關於", desc: "授權與快捷鍵" },
];

/** ⌘K: every action in the room, searchable. */
export function Palette() {
  const open = useRoomUi((s) => s.palette);
  const [query, setQuery] = useState("");
  const running = useTimer((s) => s.status === "running");

  const all = useMemo<CommandPaletteItem[]>(() => {
    const ui = useRoomUi.getState();
    const mode = (m: "home" | "focus" | "ambient" | "desk") => () => useRoomPrefs.getState().set({ mode: m });
    const items: CommandPaletteItem[] = [
      { id: "timer", group: "計時", title: running ? "暫停計時" : "開始專注", icon: running ? <Pause /> : <Play />, onSelect: timer.toggle },
      { id: "skip", group: "計時", title: "跳過這段", icon: <SkipForward />, onSelect: timer.skip },
      { id: "m-home", group: "模式", title: "時鐘模式", description: "大時鐘", icon: <House />, onSelect: mode("home") },
      { id: "m-focus", group: "模式", title: "專注模式", description: "番茄鐘", icon: <Timer />, onSelect: mode("focus") },
      { id: "m-amb", group: "模式", title: "氛圍模式", description: "只留場景", icon: <Cloud />, onSelect: mode("ambient") },
      { id: "m-desk", group: "模式", title: "主畫面", description: "放滿小工具的桌面", icon: <LayoutGrid />, onSelect: mode("desk") },
      { id: "p-scenes", group: "面板", title: "場景", icon: <ImageIcon />, onSelect: () => ui.openPanel("scenes") },
      { id: "p-together", group: "面板", title: "一起讀", description: "開房間、邀朋友", icon: <Users />, onSelect: () => ui.openPanel("together") },
      { id: "p-companion", group: "面板", title: "讀書夥伴", description: "排計畫、打氣、幫你操作", icon: <Sparkles />, onSelect: () => ui.openPanel("companion") },
      { id: "p-tasks", group: "面板", title: "任務", icon: <ListChecks />, onSelect: () => ui.openPanel("tasks") },
      { id: "p-sounds", group: "面板", title: "音景", icon: <AudioLines />, onSelect: () => ui.openPanel("sounds") },
      { id: "p-music", group: "面板", title: "音樂", icon: <Music2 />, onSelect: () => ui.openPanel("music") },
      { id: "settings", group: "面板", title: "設定", icon: <SlidersHorizontal />, onSelect: () => ui.setSettings(true) },
      { id: "sound", group: "聲音", title: "開關所有聲音", icon: <Volume2 />, onSelect: toggleSound },
      { id: "music", group: "聲音", title: "播放或暫停音樂", icon: <Music2 />, onSelect: () => void useMusic.getState().toggle() },
      { id: "music-next", group: "聲音", title: "下一首／下一台", icon: <SkipForward />, onSelect: () => useMusic.getState().next() },
      ...BUILTIN_PRESETS.map((p) => ({ id: `preset-${p.id}`, group: "音景組合", title: p.name, icon: <AudioLines />, onSelect: () => applyPreset(p) })),
      { id: "scene-minimal", group: "場景", title: "極簡", description: "只有時鐘", icon: <ImageIcon />, onSelect: () => useBridge.getState().setScene("minimal") },
      ...SPRITE_SCENES.map((sc) => ({ id: `scene-${sc.id}`, group: "場景", title: sc.name, icon: <ImageIcon />, onSelect: () => useBridge.getState().setScene(sc.id) })),
      ...GRADIENTS.map((g) => ({ id: `scene-gradient-${g.id}`, group: "場景", title: g.name, description: `生成的背景 · ${g.note}`, icon: <ImageIcon />, onSelect: () => useBridge.getState().setScene(GRADIENT_PREFIX + g.id) })),
      { id: "scene-shuffle", group: "場景", title: "隨機場景", description: "換一個不一樣的", icon: <Shuffle />, onSelect: shuffleScene },
      ...[5, 10, 15, 25, 45, 60].map((m) => ({
        id: `cd-${m}`,
        group: "倒數",
        title: `倒數 ${m} 分鐘`,
        description: "跟番茄鐘分開，時間到會響",
        icon: <AlarmClock />,
        onSelect: () => useAlarms.getState().startCountdown(m),
      })),
      { id: "cd-stop", group: "倒數", title: "取消倒數", icon: <AlarmClock />, onSelect: () => useAlarms.getState().clearCountdown() },
      ...CLOCK_STYLES.map((c) => ({ id: `style-${c.id}`, group: "時鐘樣式", title: `時鐘：${c.label}`, icon: <Clock3 />, onSelect: () => useRoomPrefs.getState().set({ clockStyle: c.id, mode: "home" }) })),
      ...SETTINGS.map((x) => ({ id: `set-${x.tab}`, group: "設定", title: `設定：${x.label}`, description: x.desc, icon: <SlidersHorizontal />, onSelect: () => ui.setSettings(true, x.tab) })),
      { id: "widgets-edit", group: "小工具", title: "編輯小工具", description: "排列、換大小、加入或移除", icon: <LayoutDashboard />, onSelect: () => useWidgets.getState().setEditing(true) },
      { id: "login", group: "帳號", title: "登入或註冊", description: "跨裝置同步、好友、群組", icon: <CircleUserRound />, onSelect: openLogin },
      { id: "shortcuts", group: "說明", title: "所有快捷鍵", icon: <Keyboard />, onSelect: () => useRoomUi.setState({ shortcuts: true }) },
      { id: "fs", group: "視窗", title: "全螢幕", icon: <Maximize />, onSelect: toggleFullscreen },
    ];
    return items;
  }, [running]);

  const q = query.trim().toLowerCase();
  const hits = q ? all.filter((i) => `${i.title} ${i.description ?? ""} ${i.group}`.toLowerCase().includes(q)) : all;
  // anything typed can also go straight to the companion
  const items: CommandPaletteItem[] = q
    ? [
        ...hits,
        {
          id: "ask",
          group: "讀書夥伴",
          title: `問夥伴：「${query.trim()}」`,
          icon: <Sparkles />,
          onSelect: () => {
            useRoomUi.getState().openPanel("companion");
            void askCompanion(query);
          },
        },
      ]
    : all;
  const close = () => {
    useRoomUi.getState().setPalette(false);
    setQuery("");
  };

  return (
    <CommandPalette
      open={open}
      onClose={close}
      query={query}
      onQueryChange={setQuery}
      items={items.map((i) => ({ ...i, onSelect: () => (close(), i.onSelect?.()) }))}
      empty={<p className="py-6 text-center text-sm text-muted-foreground">找不到「{query}」</p>}
      footer={
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span><Kbd>空白鍵</Kbd> 開始/暫停</span>
          <span><Kbd>1</Kbd><Kbd>2</Kbd><Kbd>3</Kbd><Kbd>4</Kbd> 換頁</span>
          <span><Kbd>G</Kbd><Kbd>R</Kbd><Kbd>A</Kbd><Kbd>T</Kbd><Kbd>S</Kbd><Kbd>M</Kbd> 面板</span>
          <span><Kbd>F</Kbd> 全螢幕</span>
          <span><Kbd>?</Kbd> 全部快捷鍵</span>
        </span>
      }
      labels={{ placeholder: "想做什麼？", title: "指令", close: "關閉" }}
    />
  );
}
