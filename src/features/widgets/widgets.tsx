"use client";

import {
  CalendarHeart,
  Image as ImageIcon,
  Layers,
  ListTodo,
  NotebookPen,
  PieChart,
  Repeat,
  Sunrise,
  Trophy,
  AlarmClock,
  CalendarClock,
  CalendarDays,
  ChartNoAxesColumn,
  Clock3,
  CloudSun,
  Flame,
  Globe,
  Music2,
  Pin,
  Quote,
  Target,
  Timer,
  Users,
  Waves,
  Wind,
  Zap,
} from "lucide-react";
import { useRoomPrefs, useRoomUi, type Panel, type SettingsTab } from "@/features/room/store";
import { tr } from "@/i18n/translator";
import { ON_OFF, type WidgetDef, type WT } from "./parts";
import { AlarmBody, CITY_CHOICES, CITY_DEFAULT_TZ, CalendarBody, ClockBody, CountdownBody, FocusBody, WorldClockBody } from "./w-time";
import { ExamBody, NotesBody, StreakBody, TaskBody, TodayBody, WeekBody } from "./w-study";
import { CardsBody, DayCountBody, DoneBody, FriendsBody, HabitsBody, SceneBody, SubjectsBody, SunMoonBody, TodoBody } from "./w-more";
import { BREATH_CHOICES, BreatheBody, MusicBody, QuoteBody, SoundsBody, TogetherBody, WeatherBody } from "./w-room";
export { SIZES, sizeOf, optOf, CATEGORIES, type WidgetDef } from "./parts";

/** what a tap on a widget opens */
const panel = (p: Panel) => () => useRoomUi.getState().openPanel(p);
const settingsAt = (t: SettingsTab) => () => useRoomUi.getState().setSettings(true, t);

const GOALS = (unit: "minutes" | "hours", list: number[]) => list.map((n) => ({ value: String(n), label: (t: WT) => t(`choices.${unit}`, { n }) }));

/** Every widget, in the order the gallery lists them (grouped by category there). */
const RAW: Omit<WidgetDef, "name" | "desc">[] = [
  /* ---------- time ---------- */
  {
    id: "clock",
    open: () => useRoomPrefs.getState().set({ mode: "home" }),
    icon: Clock3,
    category: "time",
    sizes: ["s", "m", "l"],
    initial: "m",
    options: [
      {
        key: "style",
        label: (t) => t("options.clock.style"),
        choices: [
          { value: "digital", label: (t) => t("choices.digital") },
          { value: "analog", label: (t) => t("choices.analog") },
        ],
        initial: "digital",
      },
      { key: "seconds", label: (t) => t("options.clock.seconds"), choices: ON_OFF, initial: "off" },
      { key: "date", label: (t) => t("options.clock.date"), choices: ON_OFF, initial: "on" },
    ],
    Body: ClockBody,
  },
  {
    id: "focus",
    open: () => useRoomPrefs.getState().set({ mode: "focus" }),
    icon: Zap,
    category: "time",
    sizes: ["s", "m", "l"],
    initial: "s",
    Body: FocusBody,
  },
  {
    id: "countdown",
    icon: Timer,
    category: "time",
    sizes: ["s", "m"],
    initial: "s",
    Body: CountdownBody,
  },
  {
    id: "alarm",
    open: settingsAt("alarms"),
    icon: AlarmClock,
    category: "time",
    sizes: ["s", "m"],
    initial: "s",
    Body: AlarmBody,
  },
  {
    id: "calendar",
    open: panel("tasks"),
    icon: CalendarDays,
    category: "time",
    sizes: ["s", "m", "l"],
    initial: "s",
    options: [
      {
        key: "first",
        label: (t) => t("options.calendar.first"),
        choices: [
          { value: "mon", label: (t) => t("choices.mon") },
          { value: "sun", label: (t) => t("choices.sun") },
        ],
        initial: "mon",
      },
    ],
    Body: CalendarBody,
  },
  {
    id: "worldclock",
    icon: Globe,
    category: "time",
    sizes: ["s", "m"],
    initial: "m",
    options: (["c1", "c2", "c3", "c4"] as const).map((key, i) => ({ key, label: (t) => t(`options.worldclock.${key}`), choices: CITY_CHOICES, initial: CITY_DEFAULT_TZ[i] })),
    Body: WorldClockBody,
  },
  /* ---------- study ---------- */
  {
    id: "today",
    open: settingsAt("stats"),
    icon: Flame,
    category: "study",
    sizes: ["s", "m", "l"],
    initial: "s",
    // the daily goal is yours (Settings → 統計, which tapping the widget opens), not this widget's: the menu sets it there
    options: [
      {
        key: "goal",
        label: (t) => t("options.today.goal"),
        choices: GOALS("minutes", [60, 90, 120, 180, 240, 300]),
        initial: "120",
        shared: { get: () => String(useRoomPrefs.getState().dailyGoalMin), set: (v) => useRoomPrefs.getState().set({ dailyGoalMin: Number(v) }) },
      },
    ],
    Body: TodayBody,
  },
  {
    id: "week",
    open: settingsAt("stats"),
    icon: ChartNoAxesColumn,
    category: "study",
    sizes: ["s", "m"],
    initial: "m",
    options: [{ key: "goal", label: (t) => t("options.week.goal"), choices: [{ value: "0", label: (t: WT) => t("choices.none") }, ...GOALS("hours", [5, 10, 15, 20, 30])], initial: "0" }],
    Body: WeekBody,
  },
  {
    id: "streak",
    open: settingsAt("stats"),
    icon: Flame,
    category: "study",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: StreakBody,
  },
  {
    id: "task",
    open: panel("tasks"),
    icon: Target,
    category: "study",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: TaskBody,
  },
  {
    id: "exam",
    open: panel("tasks"),
    icon: CalendarClock,
    category: "study",
    sizes: ["s", "m"],
    initial: "s",
    Body: ExamBody,
  },
  {
    id: "notes",
    open: settingsAt("alarms"),
    icon: Pin,
    category: "study",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: NotesBody,
  },
  /* ---------- room ---------- */
  {
    id: "weather",
    open: settingsAt("scene"),
    icon: CloudSun,
    category: "room",
    sizes: ["s", "m", "l"],
    initial: "s",
    options: [
      {
        key: "unit",
        label: (t) => t("options.weather.unit"),
        choices: [
          { value: "c", label: () => "°C" },
          { value: "f", label: () => "°F" },
        ],
        initial: "c",
      },
    ],
    Body: WeatherBody,
  },
  {
    id: "music",
    open: panel("music"),
    icon: Music2,
    category: "room",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: MusicBody,
  },
  {
    id: "sounds",
    open: panel("sounds"),
    icon: Waves,
    category: "room",
    sizes: ["s", "m", "l"],
    initial: "m",
    Body: SoundsBody,
  },
  {
    id: "together",
    open: panel("together"),
    icon: Users,
    category: "room",
    sizes: ["s", "m"],
    initial: "s",
    Body: TogetherBody,
  },
  {
    id: "quote",
    icon: Quote,
    category: "room",
    sizes: ["s", "m"],
    initial: "m",
    Body: QuoteBody,
  },
  {
    id: "breathe",
    icon: Wind,
    category: "room",
    sizes: ["s", "m", "l"],
    initial: "s",
    options: [{ key: "pattern", label: (t) => t("options.breathe.pattern"), choices: BREATH_CHOICES, initial: "box" }],
    Body: BreatheBody,
  },
  /* ---------- more ---------- */
  { id: "todo", open: panel("tasks"), icon: ListTodo, category: "study", sizes: ["s", "m", "l"], initial: "m", Body: TodoBody },
  {
    id: "subjects",
    open: settingsAt("stats"),
    icon: PieChart,
    category: "study",
    sizes: ["s", "m", "l"],
    initial: "m",
    options: [
      {
        key: "range",
        label: (t) => t("options.subjects.range"),
        choices: [
          { value: "week", label: (t) => t("choices.days7") },
          { value: "month", label: (t) => t("choices.days30") },
        ],
        initial: "week",
      },
    ],
    Body: SubjectsBody,
  },
  { id: "habits", icon: Repeat, category: "study", sizes: ["s", "m", "l"], initial: "m", Body: HabitsBody },
  { id: "cards", icon: Layers, category: "study", sizes: ["s", "m", "l"], initial: "m", Body: CardsBody },
  { id: "done", icon: NotebookPen, category: "study", sizes: ["s", "m", "l"], initial: "m", Body: DoneBody },
  { id: "daycount", icon: CalendarHeart, category: "time", sizes: ["s", "m"], initial: "s", Body: DayCountBody },
  { id: "sunmoon", icon: Sunrise, category: "time", sizes: ["s", "m", "l"], initial: "m", Body: SunMoonBody },
  { id: "scene", open: panel("scenes"), icon: ImageIcon, category: "room", sizes: ["s", "m", "l"], initial: "s", Body: SceneBody },
  { id: "friends", open: panel("together"), icon: Trophy, category: "room", sizes: ["s", "m", "l"], initial: "m", Body: FriendsBody },
];

/** Every widget, in the order the gallery lists them (grouped by category there). Names and descriptions come from the catalogue. */
export const WIDGETS: WidgetDef[] = RAW.map((d) => ({
  ...d,
  get name() {
    return tr("widgets")(`defs.${d.id}.name`);
  },
  get desc() {
    return tr("widgets")(`defs.${d.id}.desc`);
  },
}));
