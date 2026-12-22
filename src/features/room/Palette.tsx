"use client";

import { useMemo, useState } from "react";
import {
  AlarmClock,
  LayoutDashboard,
  LayoutGrid,
  CircleUserRound,
  Clock3,
  Keyboard,
  Image as ImageIcon,
  Sparkles,
  Users,
  AudioLines,
  Cloud,
  House,
  ListChecks,
  Maximize,
  Music2,
  Pause,
  Play,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Timer,
  Volume2,
  Lock,
} from "lucide-react";
import { CommandPalette, Kbd, type CommandPaletteItem } from "@yuhuanowo/yunui";
import { applyPreset, toggleSound } from "@/features/mixer/actions";
import { BUILTIN_PRESETS, presetName } from "@/features/mixer/sounds";
import { useTimer } from "@/features/timer/store";
import { engageLock } from "@/features/focus/lock";
import { timer } from "@/features/rooms/timer";
import { playback } from "@/features/music/nowPlaying";
import { sceneText } from "@/engines/scene/text";
import { useBridge } from "@/engines/bridge/store";
import { SPRITE_SCENES, spriteName } from "@/engines/scene/sprite/scenes";
import { useSiteScenes } from "@/engines/scene/sprite/use-site-scenes";
import { GRADIENTS, GRADIENT_PREFIX } from "@/engines/scene/gradient/presets";
import { shuffleScene } from "@/features/scene/scenePrefs";
import { useWidgets } from "@/features/widgets/store";
import { useRoomPrefs, useRoomUi } from "./store";
import { askCompanion } from "@/features/agent/chat";
import { toggleFullscreen } from "./useFullscreen";
import { openLogin } from "@/features/room/store";
import { useAlarms } from "@/features/alarms/store";
import { CLOCK_STYLES } from "./clock/BigClock";
import type { SettingsTab } from "./store";
import { useTranslations } from "next-intl";

const SETTINGS: SettingsTab[] = ["scene", "clock", "look", "alarms", "timer", "stats", "account", "about"];

/** ⌘K: every action in the room, searchable. */
export function Palette() {
  const site = useSiteScenes();
  const open = useRoomUi((s) => s.palette);
  const [query, setQuery] = useState("");
  const running = useTimer((s) => s.status === "running");
  const t = useTranslations("palette");
  const ts = useTranslations("settings");
  const tm = useTranslations("room");
  const tl = useTranslations("lock");

  const all = useMemo<CommandPaletteItem[]>(() => {
    const ui = useRoomUi.getState();
    const mode = (m: "home" | "focus" | "ambient" | "desk") => () => useRoomPrefs.getState().set({ mode: m });
    const items: CommandPaletteItem[] = [
      { id: "timer", group: t("groups.timer"), title: running ? t("pauseTimer") : t("startFocus"), icon: running ? <Pause /> : <Play />, onSelect: timer.toggle },
      { id: "lock", group: t("groups.timer"), title: tl("lockAction"), description: tl("lockHint"), icon: <Lock />, onSelect: () => void engageLock() },
      { id: "skip", group: t("groups.timer"), title: t("skip"), icon: <SkipForward />, onSelect: timer.skip },
      { id: "m-home", group: t("groups.modes"), title: t("modes.home.title"), description: t("modes.home.desc"), icon: <House />, onSelect: mode("home") },
      { id: "m-focus", group: t("groups.modes"), title: t("modes.focus.title"), description: t("modes.focus.desc"), icon: <Timer />, onSelect: mode("focus") },
      { id: "m-amb", group: t("groups.modes"), title: t("modes.ambient.title"), description: t("modes.ambient.desc"), icon: <Cloud />, onSelect: mode("ambient") },
      { id: "m-desk", group: t("groups.modes"), title: t("modes.desk.title"), description: t("modes.desk.desc"), icon: <LayoutGrid />, onSelect: mode("desk") },
      { id: "p-scenes", group: t("groups.panels"), title: tm("tools.scenes"), icon: <ImageIcon />, onSelect: () => ui.openPanel("scenes") },
      { id: "p-together", group: t("groups.panels"), title: tm("tools.together"), description: t("togetherDesc"), icon: <Users />, onSelect: () => ui.openPanel("together") },
      { id: "p-companion", group: t("groups.panels"), title: tm("tools.companion"), description: t("companionDesc"), icon: <Sparkles />, onSelect: () => ui.openPanel("companion") },
      { id: "p-tasks", group: t("groups.panels"), title: tm("tools.tasks"), icon: <ListChecks />, onSelect: () => ui.openPanel("tasks") },
      { id: "p-sounds", group: t("groups.panels"), title: tm("tools.sounds"), icon: <AudioLines />, onSelect: () => ui.openPanel("sounds") },
      { id: "p-music", group: t("groups.panels"), title: tm("tools.music"), icon: <Music2 />, onSelect: () => ui.openPanel("music") },
      { id: "settings", group: t("groups.panels"), title: t("settings"), icon: <SlidersHorizontal />, onSelect: () => ui.setSettings(true) },
      { id: "sound", group: t("groups.sound"), title: t("soundAll"), icon: <Volume2 />, onSelect: toggleSound },
      { id: "music", group: t("groups.sound"), title: t("musicToggle"), icon: <Music2 />, onSelect: () => playback.toggle() },
      { id: "music-next", group: t("groups.sound"), title: t("musicNext"), icon: <SkipForward />, onSelect: () => playback.next() },
      ...BUILTIN_PRESETS.map((p) => ({ id: `preset-${p.id}`, group: t("groups.presets"), title: presetName(p), icon: <AudioLines />, onSelect: () => applyPreset(p) })),
      { id: "scene-minimal", group: t("groups.scenes"), title: t("minimal"), description: t("minimalDesc"), icon: <ImageIcon />, onSelect: () => useBridge.getState().setScene("minimal") },
      ...[...SPRITE_SCENES, ...site].map((sc) => ({
        id: `scene-${sc.id}`,
        group: t("groups.scenes"),
        title: spriteName(sc),
        icon: <ImageIcon />,
        onSelect: () => useBridge.getState().setScene(sc.id),
      })),
      ...GRADIENTS.map((g) => ({
        id: `scene-gradient-${g.id}`,
        group: t("groups.scenes"),
        title: sceneText(`gradients.${g.id}.name`),
        description: t("generated", { note: sceneText(`gradients.${g.id}.note`) }),
        icon: <ImageIcon />,
        onSelect: () => useBridge.getState().setScene(GRADIENT_PREFIX + g.id),
      })),
      { id: "scene-shuffle", group: t("groups.scenes"), title: t("shuffle"), description: t("shuffleDesc"), icon: <Shuffle />, onSelect: shuffleScene },
      ...[5, 10, 15, 25, 45, 60].map((m) => ({
        id: `cd-${m}`,
        group: t("groups.countdown"),
        title: t("countdown", { n: m }),
        description: t("countdownDesc"),
        icon: <AlarmClock />,
        onSelect: () => useAlarms.getState().startCountdown(m),
      })),
      { id: "cd-stop", group: t("groups.countdown"), title: t("countdownStop"), icon: <AlarmClock />, onSelect: () => useAlarms.getState().clearCountdown() },
      ...CLOCK_STYLES.map((c) => ({
        id: `style-${c.id}`,
        group: t("groups.clockStyles"),
        title: t("clockStyle", { style: ts(`clock.styles.${c.id}`) }),
        icon: <Clock3 />,
        onSelect: () => useRoomPrefs.getState().set({ clockStyle: c.id, mode: "home" }),
      })),
      ...SETTINGS.map((x) => ({
        id: `set-${x}`,
        group: t("groups.settings"),
        title: t("settingsTab", { tab: ts(`sections.${x}.label`) }),
        description: t(`tabs.${x}`),
        icon: <SlidersHorizontal />,
        onSelect: () => ui.setSettings(true, x),
      })),
      { id: "widgets-edit", group: t("groups.widgets"), title: t("editWidgets"), description: t("editWidgetsDesc"), icon: <LayoutDashboard />, onSelect: () => useWidgets.getState().setEditing(true) },
      { id: "login", group: t("groups.account"), title: t("login"), description: t("loginDesc"), icon: <CircleUserRound />, onSelect: openLogin },
      { id: "shortcuts", group: t("groups.help"), title: t("shortcuts"), icon: <Keyboard />, onSelect: () => useRoomUi.setState({ shortcuts: true }) },
      { id: "fs", group: t("groups.window"), title: t("fullscreen"), icon: <Maximize />, onSelect: toggleFullscreen },
    ];
    return items;
  }, [running, t, ts, tm, tl, site]);

  const q = query.trim().toLowerCase();
  const hits = q ? all.filter((i) => `${i.title} ${i.description ?? ""} ${i.group}`.toLowerCase().includes(q)) : all;
  // anything typed can also go straight to the companion
  const items: CommandPaletteItem[] = q
    ? [
        ...hits,
        {
          id: "ask",
          group: t("groups.companion"),
          title: t("ask", { q: query.trim() }),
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
      empty={<p className="py-6 text-center text-sm text-muted-foreground">{t("empty", { q: query })}</p>}
      footer={
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>
            <Kbd>{t("keys.space")}</Kbd> {t("keys.startPause")}
          </span>
          <span>
            <Kbd>1</Kbd>
            <Kbd>2</Kbd>
            <Kbd>3</Kbd>
            <Kbd>4</Kbd> {t("keys.pages")}
          </span>
          <span>
            <Kbd>G</Kbd>
            <Kbd>R</Kbd>
            <Kbd>A</Kbd>
            <Kbd>T</Kbd>
            <Kbd>S</Kbd>
            <Kbd>M</Kbd> {t("keys.panels")}
          </span>
          <span>
            <Kbd>F</Kbd> {t("keys.fullscreen")}
          </span>
          <span>
            <Kbd>?</Kbd> {t("keys.all")}
          </span>
        </span>
      }
      labels={{ placeholder: t("placeholder"), title: t("title"), close: t("close") }}
    />
  );
}
