"use client";

import { isValidElement, useEffect, useState } from "react";

import { AlarmClock, ChartNoAxesColumn, Clock3, ExternalLink, Image, Info, Palette, Shuffle, Timer, UserRound } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  ChoiceCard,
  Input,
  PaletteSwatches,
  NumberInput,
  SegmentedSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  YUNUI_THEME_PRESETS,
  cn,
} from "@yuhuanowo/yunui";
import { SettingRow, SettingsGroup, SettingsShell } from "@yuhuanowo/yunui/patterns";
import { allSpriteScenes } from "@/engines/scene/sprite/scenes";
import { useSiteScenes } from "@/engines/scene/sprite/use-site-scenes";
import { useBridge } from "@/engines/bridge/store";
import { useQuality } from "@/engines/quality";
import { appleDevice, canLockKeyboard, shortcutUrl } from "@/features/focus/lock";
import { shuffleScene } from "@/features/scene/scenePrefs";
import { WeatherSettings } from "@/features/scene/WeatherSettings";
import { NotifyRow } from "./NotifyRow";
import dynamic from "next/dynamic";
import { useTimer } from "@/features/timer/store";
import { ACCENTS, useRoomPrefs, useRoomUi, type Accent, type PlayerStyle, type Tally } from "./store";
import { TALLY_ICONS } from "./tally";
import { CHIME_VOICES, playChime } from "@/engines/audio/chime";
import { unlockAudio } from "@/engines/audio/graph";
import { CLOCK_STYLES, CLOCK_FONTS as FONTS, fontName, fontNote } from "./clock/BigClock";
import { useLocale, useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";
import { LanguageRow } from "./LanguageRow";
import pkg from "../../../package.json";
import { DOCS_URL, ISSUES_URL, REPO_URL } from "@/lib/repo";

/** the low-saturation palettes make good surfaces */
const NEUTRALS: Accent[] = ["gray", "sand", "slate", "mint", "rose", "dusk"];

const SECTIONS = [
  { id: "scene", icon: Image },
  { id: "clock", icon: Clock3 },
  { id: "look", icon: Palette },
  { id: "timer", icon: Timer },
  { id: "alarms", icon: AlarmClock },
  { id: "stats", icon: ChartNoAxesColumn },
  { id: "account", icon: UserRound },
  { id: "about", icon: Info },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

function useGroups() {
  const t = useTranslations("settings");
  const item = (x: (typeof SECTIONS)[number]) => ({ key: x.id, label: t(`sections.${x.id}.label`), icon: x.icon });
  return [
    { key: "room", label: t("groups.room"), items: SECTIONS.slice(0, 5).map(item) },
    { key: "me", label: t("groups.me"), items: SECTIONS.slice(5, 7).map(item) },
    { key: "more", label: t("groups.more"), items: SECTIONS.slice(7).map(item) },
  ];
}
/** palette names in the room's language, for the swatches */
function useColorNames() {
  const t = useTranslations("settings");
  return Object.fromEntries(ACCENTS.map((a) => [a, t(`look.colors.${a}`)])) as Record<Accent, string>;
}

/** Settings: a centred floating dialog with YunUI's SettingsShell (nav + one content lane). */
// the charts only load when someone opens 統計
const loadAlarms = () => import("@/features/alarms/AlarmsPane");
const loadStats = () => import("@/features/stats/StatsPanel");
const loadAccount = () => import("./AccountPane");
/** while a pane's code arrives (first open only): its outline, not an empty page */
const PaneLoading = () => (
  <div className="flex flex-col gap-3" aria-busy aria-label={tr("settings")("loading")}>
    <Skeleton className="h-20 rounded-2xl" />
    <Skeleton className="h-32 rounded-2xl" />
  </div>
);
const AlarmsPane = dynamic(() => loadAlarms().then((m) => m.AlarmsPane), { ssr: false, loading: PaneLoading });
const StatsPanel = dynamic(() => loadStats().then((m) => m.StatsPanel), { ssr: false, loading: PaneLoading });

/** fetch every pane's code ahead of the first open (idle preload; offline use depends on it) */
export const preloadPanes = () => Promise.all([loadAlarms(), loadStats(), loadAccount()]).catch(() => {});

export function SettingsSheet() {
  const open = useRoomUi((s) => s.settings);
  const tab = useRoomUi((s) => s.settingsTab);
  const setTab = (t: Section) => useRoomUi.setState({ settingsTab: t });
  const t = useTranslations("settings");
  const groups = useGroups();
  // settings opened: fetch every pane's code now, so switching tabs never shows a blank pane
  useEffect(() => {
    if (open) void Promise.all([loadAlarms(), loadStats(), loadAccount()]).catch(() => {});
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => useRoomUi.getState().setSettings(o)}>
      <DialogContent
        closeLabel={t("close")}
        aria-describedby={undefined}
        // focus the dialog, not the first nav item: its focus ring made 場景與天氣 look selected on every page
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        className="h-[min(640px,88dvh)] w-[calc(100%-2rem)] max-sm:h-[calc(100dvh-2rem)] max-w-[880px] overflow-hidden p-0 outline-none focus-visible:outline-none focus-visible:ring-0"
      >
        <SettingsShell
          header={<DialogTitle className="text-sm font-semibold">{t("title")}</DialogTitle>}
          groups={groups}
          value={tab}
          onValueChange={(k) => setTab(k as Section)}
          navigationLabel={t("nav")}
        >
          <div className="flex h-full min-h-0 flex-col">
            {/* the page title stays put (and clear of the close button) while the page scrolls; on phones the page picker above already says it */}
            <div className="shrink-0 border-b border-border/60 py-4 pr-16 pl-8 max-sm:hidden">
              <h3 className="text-xl font-semibold tracking-tight">{t(`sections.${tab}.label`)}</h3>
            </div>
            {/* the bottom edge fades out, and the last row scrolls clear of it */}
            <div className="min-h-0 flex-1 overflow-y-auto px-8 pt-5 pb-16 max-sm:px-5 max-sm:pt-4 [mask-image:linear-gradient(to_bottom,#000_calc(100%-1.75rem),transparent)]">
              <h3 className="hidden text-xl font-semibold tracking-tight max-sm:block">{t(`sections.${tab}.label`)}</h3>
              {tab === "about" ? null : <p className="mb-6 text-sm text-muted-foreground max-sm:mt-1">{t(`sections.${tab}.desc`)}</p>}
              {/* every page is a stack of grouped cards (SettingsGroup), like system settings */}
              <div className="flex flex-col gap-7">
                {tab === "scene" && <ScenePane />}
                {tab === "clock" && <ClockPane />}
                {tab === "look" && <LookPane />}
                {tab === "alarms" && <AlarmsPane />}
                {tab === "timer" && <TimerPane />}
                {tab === "stats" && <StatsPanel />}
                {tab === "account" && <AccountPane />}
                {tab === "about" && <AboutPane />}
              </div>
            </div>
          </div>
        </SettingsShell>
      </DialogContent>
    </Dialog>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  // a switch sits beside the text; anything wider goes under it on a phone, so the description keeps its width
  const isSwitch = isValidElement(children) && children.type === Switch;
  return <SettingRow title={title} description={hint} control={children} stack={!isSwitch} />;
}

/** A grid of choices inside a group card. */
const Choices = ({ children, className }: { children: React.ReactNode; className?: string }) => <div className={cn("grid gap-2 py-4", className)}>{children}</div>;

function ScenePane() {
  const b = useBridge();
  const t = useTranslations("settings");
  return (
    <>
      <SettingsGroup title={t("scene.group")}>
        <Row title={t("scene.change")} hint={t("scene.changeHint")}>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={shuffleScene}>
              <Shuffle className="size-3.5" />
              {t("scene.shuffle")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => useRoomUi.getState().openPanel("scenes")}>
              {t("scene.open")}
            </Button>
          </div>
        </Row>
        <Row title={t("scene.perPage")} hint={t("scene.perPageHint")}>
          <Switch
            label={t("scene.perPage")}
            checked={b.scenePerPage}
            onCheckedChange={(v) => b.setScenePrefs({ scenePerPage: v, pageScenes: v ? { ...b.pageScenes, [useRoomPrefs.getState().mode]: b.sceneId } : b.pageScenes })}
          />
        </Row>
        <Row title={t("scene.shuffleOnOpen")} hint={t("scene.shuffleOnOpenHint")}>
          <Switch label={t("scene.shuffleOnOpenLabel")} checked={b.sceneShuffle} onCheckedChange={(v) => b.setScenePrefs({ sceneShuffle: v })} />
        </Row>
        <Row title={t("scene.motion")} hint={t("scene.motionHint")}>
          <Switch label={t("scene.motion")} checked={b.sceneMotion} onCheckedChange={(v) => b.setScenePrefs({ sceneMotion: v })} />
        </Row>
      </SettingsGroup>
      <WeatherSettings />
    </>
  );
}

function ClockPane() {
  const p = useRoomPrefs();
  const t = useTranslations("settings");
  return (
    <>
      <SettingsGroup title={t("clock.style")} footer={t("clock.styleFooter")}>
        <Choices className="grid-cols-3 lg:grid-cols-6">
          {CLOCK_STYLES.map((c) => (
            <ChoiceCard key={c.id} selected={p.clockStyle === c.id} onClick={() => p.set({ clockStyle: c.id })} title={t(`clock.styles.${c.id}`)} />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title={t("clock.font")}>
        <Choices className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          {FONTS.map((f) => (
            <ChoiceCard
              key={f.id}
              selected={p.clockFont === f.id}
              onClick={() => p.set({ clockFont: f.id })}
              media={
                <span className={cn("nook-face grid aspect-video place-items-center text-[26px]", f.cls)}>
                  <span>
                    <span className="nook-hours">21</span>:30
                  </span>
                </span>
              }
              title={fontName(f)}
              description={fontNote(f)}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title={t("clock.display")}>
        <Row title={t("clock.format")}>
          <SegmentedSelect
            options={[
              { value: "24", label: t("clock.h24") },
              { value: "12", label: t("clock.h12") },
            ]}
            value={p.hour12 ? "12" : "24"}
            onChange={(v) => p.set({ hour12: v === "12" })}
          />
        </Row>
        <Row title={t("clock.blink")} hint={t("clock.blinkHint")}>
          <Switch label={t("clock.blink")} checked={p.blink} onCheckedChange={(v) => p.set({ blink: v })} />
        </Row>
        <Row title={t("clock.greeting")} hint={t("clock.greetingHint")}>
          <Switch label={t("clock.greeting")} checked={p.showGreeting} onCheckedChange={(v) => p.set({ showGreeting: v })} />
        </Row>
        {p.showGreeting && (
          <Row title={t("clock.ownGreeting")} hint={t("clock.ownGreetingHint")}>
            <Input
              value={p.greetingText}
              onChange={(e) => p.set({ greetingText: e.target.value.slice(0, 40) })}
              placeholder={t("clock.ownGreetingPlaceholder")}
              aria-label={t("clock.ownGreetingLabel")}
              maxLength={40}
              className="w-56 max-sm:w-full"
            />
          </Row>
        )}
        <Row title={t("clock.quote")} hint={t("clock.quoteHint")}>
          <Switch label={t("clock.quote")} checked={p.showQuote} onCheckedChange={(v) => p.set({ showQuote: v })} />
        </Row>
        <Row title={t("clock.contrast")} hint={t("clock.contrastHint")}>
          <Switch label={t("clock.contrast")} checked={p.highContrast} onCheckedChange={(v) => p.set({ highContrast: v })} />
        </Row>
      </SettingsGroup>
      <SettingsGroup title={t("clock.time")}>
        <Row title={t("clock.netTime")} hint={t("clock.netTimeHint")}>
          <Switch label={t("clock.netTime")} checked={p.netTime} onCheckedChange={(v) => p.set({ netTime: v })} />
        </Row>
      </SettingsGroup>
    </>
  );
}

/** swatches on an even grid (two tidy rows of twelve), never a ragged wrap */
const SWATCH_GRID = "grid grid-cols-6 justify-items-center gap-x-1 gap-y-3 sm:grid-cols-12";

const PRESET_KEYS = { aurora: 1, sunset: 1, forest: 1, ocean: 1, grape: 1, ember: 1, lagoon: 1, blossom: 1, royal: 1, citrus: 1, orchid: 1, mono: 1 } as const;
const PLAYER_STYLES: PlayerStyle[] = ["pill", "card", "bar", "disc"];

/** a tiny drawing of each player shape */
function PlayerPreview({ style }: { style: PlayerStyle }) {
  const art = "shrink-0 bg-[linear-gradient(135deg,var(--accent-solid-strong),color-mix(in_srgb,var(--accent-solid-strong)_30%,#222))]";
  const line = (w: string) => <span className={cn("block h-1.5 rounded-full bg-foreground/25", w)} />;
  return (
    <span className="grid aspect-video place-items-center bg-muted/40 px-3" aria-hidden>
      {style === "pill" && (
        <span className="flex h-6 w-full items-center gap-1.5 rounded-full border border-border bg-background px-1">
          <span className={cn(art, "size-4 rounded-full")} />
          {line("w-10")}
          <span className="ml-auto size-2 rounded-full bg-foreground/40" />
        </span>
      )}
      {style === "card" && (
        <span className="flex w-full flex-col gap-1.5 rounded-xl border border-border bg-background p-1.5">
          <span className="flex items-center gap-1.5">
            <span className={cn(art, "size-6 rounded-md")} />
            <span className="space-y-1">
              {line("w-10")}
              {line("w-6 opacity-60")}
            </span>
          </span>
          <span className="block h-0.5 rounded-full bg-foreground/20">
            <span className="block h-full w-1/3 rounded-full bg-[var(--accent-solid-strong)]" />
          </span>
        </span>
      )}
      {style === "bar" && (
        <span className="relative flex h-6 w-full items-center gap-1.5 overflow-hidden rounded-md border border-border bg-background px-1">
          <span className={cn(art, "size-4 rounded-sm")} />
          {line("w-14")}
          <span className="absolute inset-x-0 bottom-0 h-0.5 bg-foreground/10">
            <span className="block h-full w-1/2 bg-[var(--accent-solid-strong)]" />
          </span>
        </span>
      )}
      {style === "disc" && (
        <span className="grid size-9 place-items-center rounded-full border-2 border-[var(--accent-solid-strong)]">
          <span className={cn(art, "size-7 rounded-full")} />
        </span>
      )}
    </span>
  );
}

function LookPane() {
  const p = useRoomPrefs();
  const t = useTranslations("settings");
  const names = useColorNames();
  return (
    <>
      <SettingsGroup>
        <LanguageRow />
      </SettingsGroup>
      <SettingsGroup title={t("look.presets")} footer={t("look.presetsFooter")}>
        <Choices className="grid-cols-3 lg:grid-cols-6">
          {Object.entries(YUNUI_THEME_PRESETS).map(([key, th]) => (
            <ChoiceCard
              key={key}
              selected={!p.sceneAccent && p.accent === th.brand && p.neutral === th.neutral}
              onClick={() => p.set({ accent: th.brand, neutral: th.neutral, sceneAccent: false })}
              media={
                <span className="flex aspect-[2/1] items-center justify-center gap-1" aria-hidden>
                  {[th.brand, th.accent, th.neutral].map((c, i) => (
                    <span key={i} className="size-4 rounded-full" style={{ background: `var(--scheme-${c}-600)` }} />
                  ))}
                </span>
              }
              title={key in PRESET_KEYS ? t(`look.presetNames.${key as keyof typeof PRESET_KEYS}`) : th.label}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title={t("look.accent")} footer={t("look.accentFooter")}>
        <div className="py-4">
          <PaletteSwatches
            className={SWATCH_GRID}
            label={t("look.accent")}
            palettes={ACCENTS}
            names={names}
            value={p.sceneAccent ? null : p.accent}
            onChange={(a) => p.set({ accent: a as Accent, sceneAccent: false })}
          />
        </div>
        <SettingRow
          stack={false}
          title={t("look.sceneLight")}
          description={t("look.sceneLightHint")}
          control={<Switch checked={p.sceneAccent} onCheckedChange={(v) => p.set({ sceneAccent: v })} aria-label={t("look.sceneLight")} />}
        />
      </SettingsGroup>
      <SettingsGroup title={t("look.player")} footer={t("look.playerFooter")}>
        <Choices className="grid-cols-2 sm:grid-cols-4">
          {PLAYER_STYLES.map((x) => (
            <ChoiceCard
              key={x}
              selected={p.playerStyle === x}
              onClick={() => p.set({ playerStyle: x })}
              media={<PlayerPreview style={x} />}
              title={t(`look.players.${x}.name`)}
              description={t(`look.players.${x}.note`)}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup
        title={t("look.neutral")}
        footer={t("look.neutralFooter")}
        action={
          p.neutral ? (
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => p.set({ neutral: null })}>
              {t("look.reset")}
            </Button>
          ) : undefined
        }
      >
        <div className="py-4">
          <PaletteSwatches className={SWATCH_GRID} label={t("look.neutral")} palettes={NEUTRALS} names={names} value={p.neutral} onChange={(a) => p.set({ neutral: a as Accent })} />
        </div>
      </SettingsGroup>
      <QualityRow />
    </>
  );
}

/** 畫面品質: auto (with what it picked now), or a level chosen by hand. */
function QualityRow() {
  const t = useTranslations("settings");
  const setting = useBridge((s) => s.quality);
  const level = useQuality((q) => q.level);
  return (
    <SettingsGroup>
      <Row title={t("look.quality.title")} hint={t("look.quality.desc")}>
        <Select value={setting} onValueChange={(v) => useBridge.getState().setQuality(v as typeof setting)}>
          <SelectTrigger className="w-40" aria-label={t("look.quality.title")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">{t("look.quality.auto", { level: t(`look.quality.${level}`) })}</SelectItem>
            {(["high", "medium", "low"] as const).map((x) => (
              <SelectItem key={x} value={x}>
                {t(`look.quality.${x}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>
    </SettingsGroup>
  );
}

/** 專注鎖定: what it does and doesn't (a page can't block other apps), and on Apple devices the 捷徑 it can run. */
function LockSettings() {
  const tt = useTranslations("settings");
  const saved = useRoomPrefs((x) => x.focusShortcut);
  const [name, setName] = useState(saved ?? "");
  const apple = appleDevice();
  const about = tt(canLockKeyboard() ? "lock.footerKeyboard" : "lock.footer");
  return (
    // what it does goes under the 捷徑 row where there is one, and is the group's one row where there isn't (no empty box)
    <SettingsGroup title={tt("lock.title")} footer={apple ? about : undefined}>
      {!apple && <SettingRow title={tt("lock.how")} description={about} />}
      {apple && (
        <Row title={tt("lock.shortcut")} hint={tt(apple === "mac" ? "lock.shortcutHintMac" : "lock.shortcutHint")}>
          <div className="flex items-center gap-2">
            <Input
              className="w-40"
              aria-label={tt("lock.shortcut")}
              placeholder={tt("lock.shortcutPlaceholder")}
              value={name}
              // kept as it is typed: closing the settings with Esc never leaves the field first
              onChange={(e) => {
                setName(e.target.value);
                useRoomPrefs.getState().set({ focusShortcut: e.target.value.trim() || null });
              }}
            />
            <Button size="sm" variant="secondary" disabled={!name.trim()} onClick={() => (window.location.href = shortcutUrl(name.trim(), true, window.location.href))}>
              {tt("lock.try")}
            </Button>
          </div>
        </Row>
      )}
    </SettingsGroup>
  );
}

/** Common ways to split study and rest; picking one sets all four numbers below. */
const TIMER_PRESETS = [
  { id: "pomodoro", focus: 25, short: 5, long: 15, rounds: 4 },
  { id: "long", focus: 50, short: 10, long: 30, rounds: 3 },
  { id: "5217", focus: 52, short: 17, long: 17, rounds: 4 },
  { id: "anime", focus: 40, short: 20, long: 20, rounds: 4 },
] as const;

function TimerPane() {
  const t = useTimer();
  const tt = useTranslations("settings");
  const stillThere = useRoomPrefs((x) => x.stillThereMin);
  const awayPause = useRoomPrefs((x) => x.awayPauseSec);
  const confetti = useRoomPrefs((s) => s.confetti);
  const tally = useRoomPrefs((s) => s.tally);
  const voice = useBridge((s) => s.chimeVoice);
  const setMin = (k: "focus" | "short" | "long", v: number) => t.configure({ minutes: { ...t.minutes, [k]: v } });
  const on = (p: (typeof TIMER_PRESETS)[number]) => t.minutes.focus === p.focus && t.minutes.short === p.short && t.minutes.long === p.long && t.roundsBeforeLong === p.rounds;
  return (
    <>
      <SettingsGroup title={tt("timer.presets")} footer={tt("timer.presetsFooter")}>
        <Choices className="grid-cols-2 sm:grid-cols-4">
          {TIMER_PRESETS.map((p) => (
            <ChoiceCard
              key={p.id}
              selected={on(p)}
              onClick={() => t.configure({ minutes: { focus: p.focus, short: p.short, long: p.long }, roundsBeforeLong: p.rounds })}
              media={<span className="grid aspect-[2/1] place-items-center font-mono text-xl font-semibold tabular-nums">{p.focus}′</span>}
              title={tt(`timer.presetNames.${p.id}`)}
              description={tt(`timer.presetNotes.${p.id}`)}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title={tt("timer.lengths")}>
        <Row title={tt("timer.focus")}>
          <NumberInput value={t.minutes.focus} min={1} max={180} onChange={(v) => setMin("focus", v)} aria-label={tt("timer.focusLabel")} className="w-28" />
        </Row>
        <Row title={tt("timer.short")}>
          <NumberInput value={t.minutes.short} min={1} max={60} onChange={(v) => setMin("short", v)} aria-label={tt("timer.shortLabel")} className="w-28" />
        </Row>
        <Row title={tt("timer.long")}>
          <NumberInput value={t.minutes.long} min={1} max={90} onChange={(v) => setMin("long", v)} aria-label={tt("timer.longLabel")} className="w-28" />
        </Row>
        <Row title={tt("timer.rounds")}>
          <NumberInput value={t.roundsBeforeLong} min={2} max={8} onChange={(v) => t.configure({ roundsBeforeLong: v })} aria-label={tt("timer.rounds")} className="w-28" />
        </Row>
      </SettingsGroup>
      <SettingsGroup title={tt("timer.auto")}>
        <Row title={tt("timer.autoBreak")}>
          <Switch label={tt("timer.autoBreakLabel")} checked={t.autoStartBreaks} onCheckedChange={(v) => t.configure({ autoStartBreaks: v })} />
        </Row>
        <Row title={tt("timer.autoFocus")}>
          <Switch label={tt("timer.autoFocusLabel")} checked={t.autoStartFocus} onCheckedChange={(v) => t.configure({ autoStartFocus: v })} />
        </Row>
        <Row title={tt("timer.away.setting")} hint={tt("timer.away.settingHint")}>
          <Select value={String(awayPause)} onValueChange={(v) => useRoomPrefs.getState().set({ awayPauseSec: Number(v) })}>
            <SelectTrigger className="w-32" aria-label={tt("timer.away.setting")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[0, 10, 30, 60, 180].map((sec) => (
                <SelectItem key={sec} value={String(sec)}>
                  {sec === 0 ? tt("timer.away.never") : sec < 60 ? tt("timer.away.sec", { s: sec }) : tt("timer.away.min", { m: sec / 60 })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
        <Row title={tt("timer.stillThere.setting")} hint={tt("timer.stillThere.settingHint")}>
          <Select value={String(stillThere)} onValueChange={(v) => useRoomPrefs.getState().set({ stillThereMin: Number(v) })}>
            <SelectTrigger className="w-32" aria-label={tt("timer.stillThere.setting")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[0, 60, 120, 180, 240].map((m) => (
                <SelectItem key={m} value={String(m)}>
                  {m ? tt("timer.stillThere.after", { h: m / 60 }) : tt("timer.stillThere.never")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
        <Row title={tt("timer.confetti")} hint={tt("timer.confettiHint")}>
          <Switch label={tt("timer.confetti")} checked={confetti} onCheckedChange={(v) => useRoomPrefs.getState().set({ confetti: v })} />
        </Row>
      </SettingsGroup>
      <LockSettings />
      <SettingsGroup title={tt("timer.chime")} footer={tt("timer.chimeFooter")}>
        <Choices className="grid-cols-2 sm:grid-cols-4">
          {CHIME_VOICES.map((v) => (
            <ChoiceCard
              key={v.id}
              selected={voice === v.id}
              onClick={() => {
                useBridge.getState().setScenePrefs({ chimeVoice: v.id });
                const g = unlockAudio();
                if (g) playChime(g, "focus-end", v.id);
              }}
              title={tt(`timer.chimes.${v.id}.name`)}
              description={tt(`timer.chimes.${v.id}.note`)}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title={tt("timer.tally")} footer={tt("timer.tallyFooter")}>
        <Choices className="grid-cols-5">
          {TALLIES.map((x) => (
            <ChoiceCard key={x} selected={tally === x} onClick={() => useRoomPrefs.getState().set({ tally: x })} media={<TallyPreview tally={x} />} title={tt(`timer.tallies.${x}`)} />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title={tt("timer.reminders")}>
        <NotifyRow />
      </SettingsGroup>
    </>
  );
}

const TALLIES: Tally[] = ["dot", "flame", "leaf", "star", "heart"];

/** three markers: two done, one now */
function TallyPreview({ tally }: { tally: Tally }) {
  const tones = ["var(--accent-solid-strong)", "var(--accent-solid-strong)", "var(--foreground)"];
  return (
    <span className="flex aspect-[2/1] items-center justify-center gap-1.5" aria-hidden>
      {tones.map((c, i) => {
        if (tally === "dot") return <span key={i} className="size-2 rounded-full" style={{ background: c }} />;
        const Mark = TALLY_ICONS[tally];
        return <Mark key={i} className="size-3.5" style={{ color: c }} fill={i < 2 ? "currentColor" : "none"} strokeWidth={2.25} />;
      })}
    </span>
  );
}

// the Better Auth client only loads once settings is opened, where people sign in or out
const AccountPane = dynamic(() => loadAccount().then((m) => m.AccountPane), { ssr: false, loading: PaneLoading });

/** The site's own source when it runs a fork (NOOK_SOURCE_URL via /api/site-config), else the upstream repo. */
function useSourceUrl() {
  const [url, setUrl] = useState(REPO_URL);
  useEffect(() => {
    let live = true;
    fetch("/api/site-config")
      .then((r) => (r.ok ? (r.json() as Promise<{ sourceUrl?: string }>) : null))
      .then((j) => {
        if (live && j?.sourceUrl) setUrl(j.sourceUrl);
      })
      .catch(() => {}); // offline: the upstream link stays
    return () => {
      live = false;
    };
  }, []);
  return url;
}

function AboutPane() {
  const t = useTranslations("settings");
  const lang = useLocale() as "zh-TW" | "en";
  useSiteScenes();
  const source = useSourceUrl();
  const sha = process.env.NOOK_BUILD_SHA;
  const link = "underline decoration-border underline-offset-2 hover:text-foreground";
  const linkRow = (title: string, href: string) => (
    <SettingRow
      key={href}
      title={title}
      stack
      control={
        <a className={cn("inline-flex items-center gap-1 break-all text-xs text-muted-foreground", link)} href={href} target="_blank" rel="noreferrer">
          {href.replace(/^https:\/\//, "")}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      }
    />
  );
  const siteScenes = allSpriteScenes().filter((s) => s.site);
  // a site's own scenes (from a pack): the author and their page; the built-in ones: the work and its page
  const credit = (s: ReturnType<typeof allSpriteScenes>[number]) => {
    const own = !!s.site;
    const licence = s.credit.licenses?.[lang] ?? s.credit.license;
    return (
      <SettingRow
        stack={false}
        key={s.id}
        title={
          own ? (
            s.credit.title
          ) : (
            <a className={link} href={s.credit.url} target="_blank" rel="noreferrer">
              {s.credit.title}
            </a>
          )
        }
        description={
          own ? (
            <a className={link} href={s.credit.url} target="_blank" rel="noreferrer">
              {s.credit.author}
            </a>
          ) : (
            s.credit.author
          )
        }
        control={licence ? <span className="max-w-48 text-right text-xs text-muted-foreground">{licence}</span> : undefined}
      />
    );
  };
  return (
    <>
      <SettingsGroup>
        <SettingRow stack={false} title={t("about.brand")} description={t("about.summary")} />
        <SettingRow
          stack={false}
          title={t("about.version")}
          control={<span className="text-xs text-muted-foreground tabular-nums">{`v${pkg.version}${sha && sha !== "unknown" ? ` · ${sha.slice(0, 7)}` : ""}`}</span>}
        />
        {linkRow(t("about.source"), source)}
        {linkRow(t("about.docs"), DOCS_URL)}
        {linkRow(t("about.issues"), ISSUES_URL)}
        <Row title={t("about.shortcuts")} hint={t("about.shortcutsHint")}>
          <Button variant="secondary" size="sm" onClick={() => useRoomUi.setState({ settings: false, shortcuts: true })}>
            {t("about.allShortcuts")}
          </Button>
        </Row>
      </SettingsGroup>
      <SettingsGroup title={t("about.credits")}>
        {allSpriteScenes()
          .filter((s) => !s.site)
          .map(credit)}
        <SettingRow stack={false} title={t("about.radio")} description={t("about.radioDesc")} />
        <SettingRow
          stack={false}
          title={t("about.shaders")}
          description={
            <a className={link} href="https://shaders.paper.design" target="_blank" rel="noreferrer">
              Paper Shaders
            </a>
          }
          control={<span className="text-xs text-muted-foreground">Apache-2.0</span>}
        />
      </SettingsGroup>
      {/* scenes this site's admin added from packs: not part of Nook, credited as their authors ask */}
      {siteScenes.length > 0 && (
        <SettingsGroup title={t("about.siteCredits")} footer={t("about.siteCreditsFooter")}>
          {siteScenes.map(credit)}
        </SettingsGroup>
      )}
    </>
  );
}
