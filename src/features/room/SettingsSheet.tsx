"use client";

import { useEffect } from "react";

import { AlarmClock, ChartNoAxesColumn, Clock3, Image, Info, LayoutDashboard, Timer, UserRound } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  ChoiceCard,
  Label,
  PaletteSwatches,
  NumberInput,
  SegmentedSelect,
  Switch,
  YUNUI_THEME_PRESETS,
  cn,
} from "@yuhuanowo/yunui";
import { SettingRow, SettingsShell } from "@yuhuanowo/yunui/patterns";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { WeatherSettings } from "@/features/scene/WeatherSettings";
import { NotifyRow } from "./NotifyRow";
import { WidgetsPane } from "@/features/widgets/WidgetsPane";
import dynamic from "next/dynamic";
import { useTimer } from "@/features/timer/store";
import { ACCENTS, useRoomPrefs, useRoomUi, type Accent } from "./store";
import { CLOCK_STYLES, CLOCK_FONTS as FONTS, loadWenkai } from "./clock/BigClock";


const ACCENT_NAMES: Record<Accent, string> = {
  gray: "灰", sand: "沙", slate: "石板", mint: "薄荷", rose: "玫瑰", dusk: "暮色", red: "紅", orange: "橘", amber: "琥珀", yellow: "黃", lime: "萊姆", moss: "苔",
  green: "綠", emerald: "翡翠", teal: "青綠", aqua: "水藍", cyan: "青", blue: "藍", indigo: "靛", violet: "紫", plum: "梅", magenta: "洋紅", fuchsia: "紫紅", pink: "粉紅",
};
/** the low-saturation palettes make good surfaces */
const NEUTRALS: Accent[] = ["gray", "sand", "slate", "mint", "rose", "dusk"];
const PRESET_NAMES: Record<string, string> = {
  aurora: "極光", sunset: "夕陽", forest: "森林", ocean: "海洋", grape: "葡萄", ember: "餘燼", lagoon: "潟湖", blossom: "花季", royal: "皇家", citrus: "柑橘", orchid: "蘭花", mono: "單色",
};

const SECTIONS = [
  { id: "scene", label: "場景與天氣", icon: Image, desc: "窗外的天氣、時間和地點。" },
  { id: "clock", label: "時鐘與配色", icon: Clock3, desc: "選項就是預覽，點了立刻套用。" },
  { id: "widgets", label: "小工具", icon: LayoutDashboard, desc: "浮在場景上的小卡片，排在格子上：哪些要顯示、什麼時候顯示。" },
  { id: "alarms", label: "鬧鐘與倒數", icon: AlarmClock, desc: "倒數、鬧鐘、提醒，還有釘在畫面上的話。" },
  { id: "timer", label: "計時器", icon: Timer, desc: "完成後自動接下一段，不會跳視窗打斷你。" },
  { id: "stats", label: "統計", icon: ChartNoAxesColumn, desc: "專注紀錄存在這台裝置，登入後會同步。" },
  { id: "account", label: "帳號", icon: UserRound, desc: "不登入也能用；登入後任務和紀錄會在你的裝置間同步。" },
  { id: "about", label: "關於", icon: Info, desc: "免費、沒有廣告。" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const GROUPS = [
  { key: "room", label: "房間", items: SECTIONS.slice(0, 5).map((x) => ({ key: x.id, label: x.label, icon: x.icon })) },
  { key: "me", label: "我", items: SECTIONS.slice(5).map((x) => ({ key: x.id, label: x.label, icon: x.icon })) },
];

/** Settings: a centred floating dialog with YunUI's SettingsShell (nav + one content lane). */
// the charts only load when someone opens 統計
const AlarmsPane = dynamic(() => import("@/features/alarms/AlarmsPane").then((m) => m.AlarmsPane), { ssr: false });
const StatsPanel = dynamic(() => import("@/features/stats/StatsPanel").then((m) => m.StatsPanel), { ssr: false });

export function SettingsSheet() {
  const open = useRoomUi((s) => s.settings);
  const tab = useRoomUi((s) => s.settingsTab);
  const setTab = (t: Section) => useRoomUi.setState({ settingsTab: t });
  const cur = SECTIONS.find((x) => x.id === tab)!;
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
        <SettingsShell
          header={<DialogTitle className="text-sm font-semibold">設定</DialogTitle>}
          groups={GROUPS}
          value={tab}
          onValueChange={(k) => setTab(k as Section)}
          navigationLabel="設定分類"
        >
          <div className="h-full overflow-y-auto px-8 pt-7 pb-10 max-sm:px-5 max-sm:pt-4">
            <h3 className="text-xl font-semibold tracking-tight">{cur.label}</h3>
            <p className="mt-1 mb-5 text-sm text-muted-foreground">{cur.desc}</p>
            {tab === "scene" && <ScenePane />}
            {tab === "clock" && <ClockPane />}
            {tab === "widgets" && <WidgetsPane />}
            {tab === "alarms" && <AlarmsPane />}
            {tab === "timer" && <TimerPane />}
            {tab === "stats" && <StatsPanel />}
            {tab === "account" && <AccountPane />}
            {tab === "about" && <AboutPane />}
          </div>
        </SettingsShell>
      </DialogContent>
    </Dialog>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <SettingRow title={title} description={hint} control={children} />;
}

const H = ({ children }: { children: React.ReactNode }) => <Label className="mt-6 mb-2 block first:mt-0">{children}</Label>;

function ScenePane() {
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
        <span>換場景在工具列的「場景」面板<span className="max-sm:hidden">（G）</span>。</span>
        <Button size="sm" variant="secondary" onClick={() => useRoomUi.getState().openPanel("scenes")}>
          打開場景
        </Button>
      </div>
      <WeatherSettings />
    </>
  );
}

function ClockPane() {
  const p = useRoomPrefs();
  useEffect(loadWenkai, []);
  return (
    <>
      <H>樣式</H>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {CLOCK_STYLES.map((c) => (
          <ChoiceCard key={c.id} selected={p.clockStyle === c.id} onClick={() => p.set({ clockStyle: c.id })} title={c.label} />
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">在時鐘畫面按 ← → 也能切換。</p>
      <H>字體</H>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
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
      </div>
      <H>配色組合</H>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {Object.entries(YUNUI_THEME_PRESETS).map(([key, t]) => (
          <ChoiceCard
            key={key}
            selected={p.accent === t.brand && p.neutral === t.neutral}
            onClick={() => p.set({ accent: t.brand, neutral: t.neutral })}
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
      </div>
      <H>主色</H>
      <p className="-mt-1 mb-2 text-xs text-muted-foreground">時鐘的小時、按鈕和重點顏色。</p>
      <PaletteSwatches label="主色" palettes={ACCENTS} names={ACCENT_NAMES} value={p.accent} onChange={(a) => p.set({ accent: a as Accent })} />
      <H>介面底色</H>
      <p className="-mt-1 mb-2 text-xs text-muted-foreground">面板和卡片帶一點點的色調。</p>
      <div className="flex flex-wrap items-center gap-3">
        <PaletteSwatches label="介面底色" palettes={NEUTRALS} names={ACCENT_NAMES} value={p.neutral} onChange={(a) => p.set({ neutral: a as Accent })} />
        <Button size="sm" variant={p.neutral ? "ghost" : "secondary"} onClick={() => p.set({ neutral: null })}>
          預設
        </Button>
      </div>
      <H>顯示</H>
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
      <Row title="每日一句" hint="右上角">
        <Switch label="每日一句" checked={p.showQuote} onCheckedChange={(v) => p.set({ showQuote: v })} />
      </Row>
      <Row title="高對比" hint="閒置時時鐘不變暗，遠遠也看得清楚">
        <Switch label="高對比" checked={p.highContrast} onCheckedChange={(v) => p.set({ highContrast: v })} />
      </Row>
      <Row title="網路校時" hint="電腦時間不準時，改用伺服器的時間">
        <Switch label="網路校時" checked={p.netTime} onCheckedChange={(v) => p.set({ netTime: v })} />
      </Row>
    </>
  );
}

function TimerPane() {
  const t = useTimer();
  const confetti = useRoomPrefs((s) => s.confetti);
  const setMin = (k: "focus" | "short" | "long", v: number) => t.configure({ minutes: { ...t.minutes, [k]: v } });
  return (
    <>
      <H>時間長度（分鐘）</H>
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
      <H>自動</H>
      <Row title="專注完自動開始休息">
        <Switch label="自動開始休息" checked={t.autoStartBreaks} onCheckedChange={(v) => t.configure({ autoStartBreaks: v })} />
      </Row>
      <Row title="休息完自動開始專注">
        <Switch label="自動開始專注" checked={t.autoStartFocus} onCheckedChange={(v) => t.configure({ autoStartFocus: v })} />
      </Row>
      <Row title="完成時放彩帶" hint="系統開啟「減少動態效果」時不會放">
        <Switch label="完成時放彩帶" checked={confetti} onCheckedChange={(v) => useRoomPrefs.getState().set({ confetti: v })} />
      </Row>
      <H>提醒</H>
      <NotifyRow />
    </>
  );
}

// the Better Auth client only loads here, where people actually sign in or out
const AccountPane = dynamic(() => import("./AccountPane").then((m) => m.AccountPane), { ssr: false });

function AboutPane() {
  return (
    <>
      <div className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
        <p>窩 Nook 是免費的線上自習空間，沒有廣告。</p>
        {SPRITE_SCENES.map((s) => (
          <p key={s.id}>
            場景「{s.name}」：
            <a className="underline decoration-border underline-offset-2 hover:text-foreground" href={s.credit.url} target="_blank" rel="noreferrer">
              {s.credit.title}
            </a>
            ，{s.credit.author}，{s.credit.license}
          </p>
        ))}
        <p>電台：Lofi Girl（YouTube 嵌入）</p>
      </div>
      <H>快捷鍵</H>
      <Button variant="secondary" size="sm" onClick={() => useRoomUi.setState({ settings: false, shortcuts: true })}>
        看所有快捷鍵
      </Button>
    </>
  );
}
