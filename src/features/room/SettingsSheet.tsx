"use client";

import { useEffect, useState } from "react";

import { AlarmClock, ChartNoAxesColumn, Clock3, Image, Info, Timer, Trash2, UserRound } from "lucide-react";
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
  cn,
} from "@yuhuanowo/yunui";
import { SettingRow, SettingsShell } from "@yuhuanowo/yunui/patterns";
import { useBridge } from "@/engines/bridge/store";
import { MINIMAL_ID, SPRITE_SCENES, isMinimal } from "@/engines/scene/sprite/scenes";
import { MinimalThumb } from "@/features/scene/MinimalThumb";
import { LocalScenes } from "./panels/ScenesPanel";
import dynamic from "next/dynamic";
import { useTimer } from "@/features/timer/store";
import { ACCENTS, useRoomPrefs, useRoomUi, type Accent } from "./store";
import { CLOCK_STYLES, CLOCK_FONTS as FONTS, loadWenkai } from "./clock/BigClock";


const ACCENT_NAMES: Record<Accent, string> = { violet: "紫", orange: "橘", rose: "玫瑰", amber: "琥珀", teal: "青綠", blue: "藍", lime: "萊姆", pink: "粉紅" };

const SECTIONS = [
  { id: "scene", label: "場景", icon: Image, desc: "選一個想待的地方。" },
  { id: "clock", label: "時鐘", icon: Clock3, desc: "選項就是預覽，點了立刻套用。" },
  { id: "alarms", label: "鬧鐘與倒數", icon: AlarmClock, desc: "倒數、鬧鐘、提醒，還有釘在畫面上的話。" },
  { id: "timer", label: "計時器", icon: Timer, desc: "完成後自動接下一段，不會跳視窗打斷你。" },
  { id: "stats", label: "統計", icon: ChartNoAxesColumn, desc: "專注紀錄存在這台裝置，登入後會同步。" },
  { id: "account", label: "帳號", icon: UserRound, desc: "不登入也能用；登入後任務和紀錄會在你的裝置間同步。" },
  { id: "about", label: "關於", icon: Info, desc: "免費、沒有廣告。" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const GROUPS = [
  { key: "room", label: "房間", items: SECTIONS.slice(0, 4).map((x) => ({ key: x.id, label: x.label, icon: x.icon })) },
  { key: "me", label: "我", items: SECTIONS.slice(4).map((x) => ({ key: x.id, label: x.label, icon: x.icon })) },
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
        className="h-[min(640px,88dvh)] w-[calc(100%-2rem)] max-w-[880px] overflow-hidden p-0"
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
  const sceneId = useBridge((s) => s.sceneId);
  const syncMode = useBridge((s) => s.syncMode);
  const b = useBridge.getState();
  return (
    <>
      <LocalScenes sceneId={sceneId} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        <ChoiceCard selected={isMinimal(sceneId)} onClick={() => b.setScene(MINIMAL_ID)} media={<MinimalThumb />} title="極簡" description="只有時鐘" />
        {SPRITE_SCENES.map((sc) => (
          <ChoiceCard
            key={sc.id}
            selected={sc.id === sceneId}
            onClick={() => b.setScene(sc.id)}
            // eslint-disable-next-line @next/next/no-img-element
            media={<img src={sc.thumb} alt="" className="aspect-video object-cover [image-rendering:pixelated]" />}
            title={sc.name}
            description={`${sc.credit.author.split(" (")[0]}（${sc.credit.license}）`}
          />
        ))}
      </div>
      <H>天氣</H>
      <Row title="跟著真實天氣" hint="外面下雨，窗外也下雨">
        <Switch
          label="跟著真實天氣"
          checked={syncMode === "live"}
          onCheckedChange={(v) => b.setSyncMode(v ? "live" : "locked")}
        />
      </Row>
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
      <H>小時的顏色</H>
      <PaletteSwatches label="小時的顏色" palettes={ACCENTS} names={ACCENT_NAMES} value={p.accent} onChange={(a) => p.set({ accent: a as Accent })} />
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
      <Row title="封面當背景" hint="播音樂時，封面模糊地鋪在場景上">
        <Switch label="封面當背景" checked={p.coverBackdrop} onCheckedChange={(v) => p.set({ coverBackdrop: v })} />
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
      <ClearData />
    </>
  );
}

/** Danger zone: wipe everything this browser keeps (tasks, records, settings, alarms). */
function ClearData() {
  const [sure, setSure] = useState(false);
  return (
    <div className="mt-8 rounded-xl border border-[var(--danger-border-medium)] p-4">
      <p className="text-sm font-medium">清除這台裝置的資料</p>
      <p className="mt-1 text-xs text-muted-foreground">任務、專注紀錄、設定、鬧鐘、音樂連結都會刪掉，沒辦法復原。登入過的話，雲端那份還在。</p>
      <Button
        variant={sure ? "destructive" : "secondary"}
        size="sm"
        className="mt-3"
        onClick={async () => {
          if (!sure) return setSure(true);
          localStorage.clear();
          sessionStorage.clear();
          await new Promise((r) => {
            const q = indexedDB.deleteDatabase("nook");
            q.onsuccess = q.onerror = q.onblocked = r;
          });
          location.reload();
        }}
      >
        <Trash2 className="size-4" />
        {sure ? "確定要全部刪掉" : "清除資料"}
      </Button>
    </div>
  );
}
