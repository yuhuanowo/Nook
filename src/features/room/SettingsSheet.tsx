"use client";

import { useEffect } from "react";

import { AlarmClock, ChartNoAxesColumn, Clock3, Image, Info, Palette, Shuffle, Timer, UserRound } from "lucide-react";
import { Button, Dialog, DialogContent, DialogTitle, ChoiceCard, Input, PaletteSwatches, NumberInput, SegmentedSelect, Skeleton, Switch, YUNUI_THEME_PRESETS, cn } from "@yuhuanowo/yunui";
import { SettingRow, SettingsGroup, SettingsShell } from "@yuhuanowo/yunui/patterns";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { useBridge } from "@/engines/bridge/store";
import { shuffleScene } from "@/features/scene/scenePrefs";
import { WeatherSettings } from "@/features/scene/WeatherSettings";
import { NotifyRow } from "./NotifyRow";
import dynamic from "next/dynamic";
import { useTimer } from "@/features/timer/store";
import { ACCENTS, useRoomPrefs, useRoomUi, type Accent, type PlayerStyle, type Tally } from "./store";
import { TALLY_ICONS } from "./tally";
import { CHIME_VOICES, playChime } from "@/engines/audio/chime";
import { unlockAudio } from "@/engines/audio/graph";
import { CLOCK_STYLES, CLOCK_FONTS as FONTS, loadWenkai } from "./clock/BigClock";

const ACCENT_NAMES: Record<Accent, string> = {
  gray: "灰",
  sand: "沙",
  slate: "石板",
  mint: "薄荷",
  rose: "玫瑰",
  dusk: "暮色",
  red: "紅",
  orange: "橘",
  amber: "琥珀",
  yellow: "黃",
  lime: "萊姆",
  moss: "苔",
  green: "綠",
  emerald: "翡翠",
  teal: "青綠",
  aqua: "水藍",
  cyan: "青",
  blue: "藍",
  indigo: "靛",
  violet: "紫",
  plum: "梅",
  magenta: "洋紅",
  fuchsia: "紫紅",
  pink: "粉紅",
};
/** the low-saturation palettes make good surfaces */
const NEUTRALS: Accent[] = ["gray", "sand", "slate", "mint", "rose", "dusk"];
const PRESET_NAMES: Record<string, string> = {
  aurora: "極光",
  sunset: "夕陽",
  forest: "森林",
  ocean: "海洋",
  grape: "葡萄",
  ember: "餘燼",
  lagoon: "潟湖",
  blossom: "花季",
  royal: "皇家",
  citrus: "柑橘",
  orchid: "蘭花",
  mono: "單色",
};

const SECTIONS = [
  {
    id: "scene",
    label: "場景與天氣",
    icon: Image,
    desc: "窗外的天氣、時間和地點。",
  },
  {
    id: "clock",
    label: "時鐘",
    icon: Clock3,
    desc: "選項就是預覽，點了立刻套用。",
  },
  {
    id: "look",
    label: "外觀",
    icon: Palette,
    desc: "主色、配色組合、介面底色。",
  },
  {
    id: "timer",
    label: "計時器",
    icon: Timer,
    desc: "完成後自動接下一段，不會跳視窗打斷你。",
  },
  {
    id: "alarms",
    label: "鬧鐘與倒數",
    icon: AlarmClock,
    desc: "倒數、鬧鐘、提醒，還有釘在畫面上的話。",
  },
  {
    id: "stats",
    label: "統計",
    icon: ChartNoAxesColumn,
    desc: "專注紀錄存在這台裝置，登入後會同步。",
  },
  {
    id: "account",
    label: "帳號",
    icon: UserRound,
    desc: "不登入也能用；登入後任務和紀錄會在你的裝置間同步。",
  },
  { id: "about", label: "關於", icon: Info, desc: "免費、沒有廣告。" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const item = (x: (typeof SECTIONS)[number]) => ({
  key: x.id,
  label: x.label,
  icon: x.icon,
});
const GROUPS = [
  { key: "room", label: "房間", items: SECTIONS.slice(0, 5).map(item) },
  { key: "me", label: "我", items: SECTIONS.slice(5, 7).map(item) },
  { key: "more", label: "其他", items: SECTIONS.slice(7).map(item) },
];

/** Settings: a centred floating dialog with YunUI's SettingsShell (nav + one content lane). */
// the charts only load when someone opens 統計
const loadAlarms = () => import("@/features/alarms/AlarmsPane");
const loadStats = () => import("@/features/stats/StatsPanel");
const loadAccount = () => import("./AccountPane");
/** while a pane's code arrives (first open only): its outline, not an empty page */
const PaneLoading = () => (
  <div className="flex flex-col gap-3" aria-busy aria-label="載入中">
    <Skeleton className="h-20 rounded-2xl" />
    <Skeleton className="h-32 rounded-2xl" />
  </div>
);
const AlarmsPane = dynamic(() => loadAlarms().then((m) => m.AlarmsPane), { ssr: false, loading: PaneLoading });
const StatsPanel = dynamic(() => loadStats().then((m) => m.StatsPanel), { ssr: false, loading: PaneLoading });

export function SettingsSheet() {
  const open = useRoomUi((s) => s.settings);
  const tab = useRoomUi((s) => s.settingsTab);
  const setTab = (t: Section) => useRoomUi.setState({ settingsTab: t });
  const cur = SECTIONS.find((x) => x.id === tab)!;
  // settings opened: fetch every pane's code now, so switching tabs never shows a blank pane
  useEffect(() => {
    if (open) void Promise.all([loadAlarms(), loadStats(), loadAccount()]).catch(() => {});
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => useRoomUi.getState().setSettings(o)}>
      <DialogContent
        closeLabel="關閉設定"
        aria-describedby={undefined}
        // focus the dialog, not the first nav item: its focus ring made 場景與天氣 look selected on every page
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        className="h-[min(640px,88dvh)] w-[calc(100%-2rem)] max-w-[880px] overflow-hidden p-0 outline-none focus-visible:outline-none focus-visible:ring-0"
      >
        <SettingsShell header={<DialogTitle className="text-sm font-semibold">設定</DialogTitle>} groups={GROUPS} value={tab} onValueChange={(k) => setTab(k as Section)} navigationLabel="設定分類">
          <div className="h-full overflow-y-auto px-8 pt-7 pb-10 max-sm:px-5 max-sm:pt-4">
            <h3 className="text-xl font-semibold tracking-tight">{cur.label}</h3>
            <p className="mt-1 mb-6 text-sm text-muted-foreground">{cur.desc}</p>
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
        </SettingsShell>
      </DialogContent>
    </Dialog>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <SettingRow title={title} description={hint} control={children} className="max-sm:flex-wrap" />;
}

/** A grid of choices inside a group card. */
const Choices = ({ children, className }: { children: React.ReactNode; className?: string }) => <div className={cn("grid gap-2 py-4", className)}>{children}</div>;

function ScenePane() {
  const b = useBridge();
  return (
    <>
      <SettingsGroup title="場景">
        <Row title="換場景" hint="在工具列的「場景」面板挑；窗外的時間跟著你的地點。">
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={shuffleScene}>
              <Shuffle className="size-3.5" />
              隨機
            </Button>
            <Button size="sm" variant="secondary" onClick={() => useRoomUi.getState().openPanel("scenes")}>
              打開場景
            </Button>
          </div>
        </Row>
        <Row title="每頁各自的場景" hint="時鐘、專注、氛圍、主畫面各記得自己的場景；在哪一頁挑，就只換那一頁。">
          <Switch label="每頁各自的場景" checked={b.scenePerPage} onCheckedChange={(v) => b.setScenePrefs({ scenePerPage: v, pageScenes: v ? { ...b.pageScenes, [useRoomPrefs.getState().mode]: b.sceneId } : b.pageScenes })} />
        </Row>
        <Row title="每次打開換一個" hint="打開 Nook 時隨機挑一個場景。">
          <Switch label="每次打開換一個場景" checked={b.sceneShuffle} onCheckedChange={(v) => b.setScenePrefs({ sceneShuffle: v })} />
        </Row>
        <Row title="生成的背景會動" hint="漸層、熔岩燈、極光慢慢流動；關掉只留一張靜止的。系統開啟「減少動態效果」時一律靜止。">
          <Switch label="生成的背景會動" checked={b.sceneMotion} onCheckedChange={(v) => b.setScenePrefs({ sceneMotion: v })} />
        </Row>
      </SettingsGroup>
      <WeatherSettings />
    </>
  );
}

function ClockPane() {
  const p = useRoomPrefs();
  useEffect(loadWenkai, []);
  return (
    <>
      <SettingsGroup title="樣式" footer="在時鐘畫面按 ← → 也能切換。">
        <Choices className="grid-cols-3 sm:grid-cols-6">
          {CLOCK_STYLES.map((c) => (
            <ChoiceCard key={c.id} selected={p.clockStyle === c.id} onClick={() => p.set({ clockStyle: c.id })} title={c.label} />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title="字體">
        <Choices className="grid-cols-2 sm:grid-cols-5">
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
              title={f.name}
              description={f.note}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title="顯示">
        <Row title="時間格式">
          <SegmentedSelect
            options={[
              { value: "24", label: "24 小時" },
              { value: "12", label: "12 小時" },
            ]}
            value={p.hour12 ? "12" : "24"}
            onChange={(v) => p.set({ hour12: v === "12" })}
          />
        </Row>
        <Row title="冒號閃爍" hint="跟著秒數一明一暗">
          <Switch label="冒號閃爍" checked={p.blink} onCheckedChange={(v) => p.set({ blink: v })} />
        </Row>
        <Row title="問候語" hint="時鐘上方那一句">
          <Switch label="問候語" checked={p.showGreeting} onCheckedChange={(v) => p.set({ showGreeting: v })} />
        </Row>
        {p.showGreeting && (
          <Row title="自己寫一句" hint="留空就依時段自動問候">
            <Input value={p.greetingText} onChange={(e) => p.set({ greetingText: e.target.value.slice(0, 40) })} placeholder="例如：今天也一起加油" aria-label="自己的問候語" maxLength={40} className="w-56 max-sm:w-full" />
          </Row>
        )}
        <Row title="每日一句" hint="右上角">
          <Switch label="每日一句" checked={p.showQuote} onCheckedChange={(v) => p.set({ showQuote: v })} />
        </Row>
        <Row title="夜間紅光" hint="22:00–6:00 閒置時，整個畫面變成暗紅色，不刺眼">
          <Switch label="夜間紅光" checked={p.nightRed} onCheckedChange={(v) => p.set({ nightRed: v })} />
        </Row>
        <Row title="高對比" hint="閒置時時鐘不變暗，遠遠也看得清楚">
          <Switch label="高對比" checked={p.highContrast} onCheckedChange={(v) => p.set({ highContrast: v })} />
        </Row>
      </SettingsGroup>
      <SettingsGroup title="時間">
        <Row title="網路校時" hint="電腦時間不準時，改用伺服器的時間">
          <Switch label="網路校時" checked={p.netTime} onCheckedChange={(v) => p.set({ netTime: v })} />
        </Row>
      </SettingsGroup>
    </>
  );
}

const PLAYER_STYLES: { id: PlayerStyle; name: string; note: string }[] = [
  { id: "pill", name: "膠囊", note: "最小一顆" },
  { id: "card", name: "卡片", note: "封面和進度" },
  { id: "bar", name: "長條", note: "一行加進度線" },
  { id: "disc", name: "唱片", note: "只留封面" },
];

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
  return (
    <>
      <SettingsGroup title="配色組合" footer="一次換好主色和底色；之後還能各自微調。">
        <Choices className="grid-cols-3 sm:grid-cols-6">
          {Object.entries(YUNUI_THEME_PRESETS).map(([key, t]) => (
            <ChoiceCard
              key={key}
              selected={!p.sceneAccent && p.accent === t.brand && p.neutral === t.neutral}
              onClick={() => p.set({ accent: t.brand, neutral: t.neutral, sceneAccent: false })}
              media={
                <span className="flex aspect-[2/1] items-center justify-center gap-1" aria-hidden>
                  {[t.brand, t.accent, t.neutral].map((c, i) => (
                    <span key={i} className="size-4 rounded-full" style={{ background: `var(--scheme-${c}-600)` }} />
                  ))}
                </span>
              }
              title={PRESET_NAMES[key] ?? t.label}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title="主色" footer="時鐘的小時、小工具和按鈕的重點顏色。選一個顏色就會用它。">
        <div className="py-4">
          <PaletteSwatches label="主色" palettes={ACCENTS} names={ACCENT_NAMES} value={p.sceneAccent ? null : p.accent} onChange={(a) => p.set({ accent: a as Accent, sceneAccent: false })} />
        </div>
        <SettingRow
          title="跟著場景的光"
          description="在場景上，時鐘改用場景自己的光色（蠟燭的橘、櫻花的粉…）。"
          control={<Switch checked={p.sceneAccent} onCheckedChange={(v) => p.set({ sceneAccent: v })} aria-label="跟著場景的光" />}
        />
      </SettingsGroup>
      <SettingsGroup title="音樂播放器" footer="左下角正在播放的樣子。YouTube 和貼上的連結要讓官方播放器留在畫面上，會照樣式重排，但不會換掉播放器。">
        <Choices className="grid-cols-2 sm:grid-cols-4">
          {PLAYER_STYLES.map((x) => (
            <ChoiceCard key={x.id} selected={p.playerStyle === x.id} onClick={() => p.set({ playerStyle: x.id })} media={<PlayerPreview style={x.id} />} title={x.name} description={x.note} />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup
        title="介面底色"
        footer="面板和卡片帶一點點的色調。"
        action={
          p.neutral ? (
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => p.set({ neutral: null })}>
              回到預設
            </Button>
          ) : undefined
        }
      >
        <div className="py-4">
          <PaletteSwatches label="介面底色" palettes={NEUTRALS} names={ACCENT_NAMES} value={p.neutral} onChange={(a) => p.set({ neutral: a as Accent })} />
        </div>
      </SettingsGroup>
    </>
  );
}

/** Common ways to split study and rest; picking one sets all four numbers below. */
const TIMER_PRESETS: { id: string; name: string; note: string; focus: number; short: number; long: number; rounds: number }[] = [
  { id: "pomodoro", name: "番茄鐘", note: "25 · 5 · 長 15", focus: 25, short: 5, long: 15, rounds: 4 },
  { id: "long", name: "長專注", note: "50 · 10 · 長 30", focus: 50, short: 10, long: 30, rounds: 3 },
  { id: "5217", name: "52 / 17", note: "52 · 17", focus: 52, short: 17, long: 17, rounds: 4 },
  { id: "anime", name: "一集動畫", note: "40 · 20 看一集", focus: 40, short: 20, long: 20, rounds: 4 },
];

function TimerPane() {
  const t = useTimer();
  const confetti = useRoomPrefs((s) => s.confetti);
  const tally = useRoomPrefs((s) => s.tally);
  const voice = useBridge((s) => s.chimeVoice);
  const setMin = (k: "focus" | "short" | "long", v: number) => t.configure({ minutes: { ...t.minutes, [k]: v } });
  const on = (p: (typeof TIMER_PRESETS)[number]) => t.minutes.focus === p.focus && t.minutes.short === p.short && t.minutes.long === p.long && t.roundsBeforeLong === p.rounds;
  return (
    <>
      <SettingsGroup title="時間組合" footer="選一個就會填好下面的時間；之後還能自己改。">
        <Choices className="grid-cols-2 sm:grid-cols-4">
          {TIMER_PRESETS.map((p) => (
            <ChoiceCard
              key={p.id}
              selected={on(p)}
              onClick={() => t.configure({ minutes: { focus: p.focus, short: p.short, long: p.long }, roundsBeforeLong: p.rounds })}
              media={<span className="grid aspect-[2/1] place-items-center font-mono text-xl font-semibold tabular-nums">{p.focus}′</span>}
              title={p.name}
              description={p.note}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title="時間長度（分鐘）">
        <Row title="專注">
          <NumberInput value={t.minutes.focus} min={1} max={180} onChange={(v) => setMin("focus", v)} aria-label="專注分鐘" className="w-28" />
        </Row>
        <Row title="短休息">
          <NumberInput value={t.minutes.short} min={1} max={60} onChange={(v) => setMin("short", v)} aria-label="短休息分鐘" className="w-28" />
        </Row>
        <Row title="長休息">
          <NumberInput value={t.minutes.long} min={1} max={90} onChange={(v) => setMin("long", v)} aria-label="長休息分鐘" className="w-28" />
        </Row>
        <Row title="幾輪後長休息">
          <NumberInput value={t.roundsBeforeLong} min={2} max={8} onChange={(v) => t.configure({ roundsBeforeLong: v })} aria-label="幾輪後長休息" className="w-28" />
        </Row>
      </SettingsGroup>
      <SettingsGroup title="自動">
        <Row title="專注完自動開始休息">
          <Switch label="自動開始休息" checked={t.autoStartBreaks} onCheckedChange={(v) => t.configure({ autoStartBreaks: v })} />
        </Row>
        <Row title="休息完自動開始專注">
          <Switch label="自動開始專注" checked={t.autoStartFocus} onCheckedChange={(v) => t.configure({ autoStartFocus: v })} />
        </Row>
        <Row title="完成時放彩帶" hint="系統開啟「減少動態效果」時不會放">
          <Switch label="完成時放彩帶" checked={confetti} onCheckedChange={(v) => useRoomPrefs.getState().set({ confetti: v })} />
        </Row>
      </SettingsGroup>
      <SettingsGroup title="提示音" footer="一段結束時響的聲音（選了會先試聽）。鬧鐘一律會響。">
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
              title={v.name}
              description={v.note}
            />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title="每一輪的記號" footer="專注頁上，長休息前每一輪一個。">
        <Choices className="grid-cols-5">
          {TALLIES.map((x) => (
            <ChoiceCard key={x.id} selected={tally === x.id} onClick={() => useRoomPrefs.getState().set({ tally: x.id })} media={<TallyPreview tally={x.id} />} title={x.name} />
          ))}
        </Choices>
      </SettingsGroup>
      <SettingsGroup title="提醒">
        <NotifyRow />
      </SettingsGroup>
    </>
  );
}

const TALLIES: { id: Tally; name: string }[] = [
  { id: "dot", name: "圓點" },
  { id: "flame", name: "火" },
  { id: "leaf", name: "葉子" },
  { id: "star", name: "星星" },
  { id: "heart", name: "愛心" },
];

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

function AboutPane() {
  return (
    <>
      <SettingsGroup title="窩 Nook">
        <Row title="免費的線上自習空間" hint="沒有廣告、不賣資料。不登入也能用，資料存在這台裝置。">
          <span className="text-xs text-muted-foreground">v{process.env.NEXT_PUBLIC_APP_VERSION ?? "0.1"}</span>
        </Row>
        <Row title="快捷鍵" hint="按 ? 也能打開">
          <Button variant="secondary" size="sm" onClick={() => useRoomUi.setState({ settings: false, shortcuts: true })}>
            看所有快捷鍵
          </Button>
        </Row>
      </SettingsGroup>
      <SettingsGroup title="素材來源" footer="1041uuu 的作品經作者同意使用（非商業、需標示作者）。">
        {SPRITE_SCENES.map((s) => (
          <SettingRow
            key={s.id}
            title={s.name}
            description={
              <>
                <a className="underline decoration-border underline-offset-2 hover:text-foreground" href={s.credit.url} target="_blank" rel="noreferrer">
                  {s.credit.title}
                </a>
                ，{s.credit.author}
              </>
            }
            control={
              <span className="text-xs text-muted-foreground">
                {s.credit.license.replace("，經作者同意使用（非商業、需標示作者）", "").replace("經作者同意使用（非商業、需標示作者）", "授權使用")}
              </span>
            }
          />
        ))}
        <SettingRow title="電台" description="Lofi Girl（YouTube 嵌入）" />
        <SettingRow
          title="生成的背景"
          description={
            <a className="underline decoration-border underline-offset-2 hover:text-foreground" href="https://shaders.paper.design" target="_blank" rel="noreferrer">
              Powered by Paper Shaders
            </a>
          }
          control={<span className="text-xs text-muted-foreground">Apache-2.0</span>}
        />
      </SettingsGroup>
    </>
  );
}
