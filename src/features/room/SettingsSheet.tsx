"use client";

import { LogOut } from "lucide-react";
import {
  Button,
  NumberInput,
  SegmentedSelect,
  Sheet,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
} from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { StatsPanel } from "@/features/stats/StatsPanel";
import { useTimer } from "@/features/timer/store";
import { signIn, signOut, useSession } from "@/lib/auth/client";
import { useRoomPrefs, useRoomUi, type ClockFont } from "./store";
import { BARE } from "./ui";

const FONTS: { id: ClockFont; name: string; note: string; cls: string }[] = [
  { id: "figtree", name: "Figtree", note: "俐落，預設", cls: "font-clock-figtree" },
  { id: "quicksand", name: "Quicksand", note: "圓潤可愛", cls: "font-clock-quicksand" },
  { id: "sora", name: "Sora", note: "寬、有科技感", cls: "font-clock-sora" },
];

export function SettingsSheet() {
  const open = useRoomUi((s) => s.settings);
  return (
    <Sheet open={open} onClose={() => useRoomUi.getState().setSettings(false)} title="設定" closeLabel="關閉設定">
      <Tabs defaultValue="scene" className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-4 mt-1 grid grid-cols-5">
          <TabsTrigger value="scene">場景</TabsTrigger>
          <TabsTrigger value="clock">時鐘</TabsTrigger>
          <TabsTrigger value="timer">計時</TabsTrigger>
          <TabsTrigger value="stats">統計</TabsTrigger>
          <TabsTrigger value="account">帳號</TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-6">
          <TabsContent value="scene">
            <ScenePane />
          </TabsContent>
          <TabsContent value="clock">
            <ClockPane />
          </TabsContent>
          <TabsContent value="timer">
            <TimerPane />
          </TabsContent>
          <TabsContent value="stats">
            <StatsPanel />
          </TabsContent>
          <TabsContent value="account">
            <AccountPane />
          </TabsContent>
        </div>
      </Tabs>
    </Sheet>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/[.06] py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="mt-0.5 text-xs text-white/50">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-5 mb-2.5 text-[13px] font-semibold text-white/60 first:mt-2">{children}</h3>;

function ScenePane() {
  const sceneId = useBridge((s) => s.sceneId);
  const syncMode = useBridge((s) => s.syncMode);
  const b = useBridge.getState();
  return (
    <>
      <H>場景</H>
      <div className="grid grid-cols-2 gap-2.5">
        {SPRITE_SCENES.map((sc) => (
          <Button
            key={sc.id}
            variant="ghost"
            onClick={() => b.setScene(sc.id)}
            className={cn(BARE, "nook-card block border border-white/[.08] bg-white/[.03] text-left", sc.id === sceneId && "is-on")}
            aria-pressed={sc.id === sceneId}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sc.thumb} alt="" className="aspect-video w-full object-cover [image-rendering:pixelated]" />
            <span className="block px-2.5 py-2 text-left text-[13px] font-semibold">
              {sc.name}
              <span className="block text-[11.5px] font-normal text-white/45">{sc.credit.author.split(" (")[0]}・{sc.credit.license}</span>
            </span>
          </Button>
        ))}
        <div className="nook-card grid aspect-[4/3] place-items-center p-3 text-center text-xs text-white/45">更多場景整理授權中</div>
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
  return (
    <>
      <H>字體</H>
      <div className="grid grid-cols-3 gap-2">
        {FONTS.map((f) => (
          <Button key={f.id} variant="ghost" onClick={() => p.set({ clockFont: f.id })} className={cn(BARE, "nook-card block border border-white/[.08] bg-white/[.03] text-left", p.clockFont === f.id && "is-on")} aria-pressed={p.clockFont === f.id}>
            <span className={cn("grid aspect-video place-items-center bg-white/[.03] text-[28px] font-bold tabular-nums", f.cls)}>21:30</span>
            <span className="block px-2 py-1.5 text-left text-xs font-semibold">
              {f.name}
              <span className="block font-normal text-white/45">{f.note}</span>
            </span>
          </Button>
        ))}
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
      <Row title="問候語" hint="時鐘上方那一句">
        <Switch label="問候語" checked={p.showGreeting} onCheckedChange={(v) => p.set({ showGreeting: v })} />
      </Row>
      <Row title="每日一句" hint="右上角">
        <Switch label="每日一句" checked={p.showQuote} onCheckedChange={(v) => p.set({ showQuote: v })} />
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

function AccountPane() {
  const { data, isPending } = useSession();
  const user = data?.user;
  return (
    <>
      <H>帳號</H>
      {user ? (
        <div className="space-y-3">
          <p className="text-sm">
            已登入：<b>{user.name || user.email}</b>
          </p>
          <p className="text-xs text-white/50">任務、紀錄和組合會在你的裝置之間同步。</p>
          <Button variant="secondary" onClick={() => void signOut()}>
            <LogOut className="size-4" />
            登出
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-white/55">不登入也能用，資料存在這台裝置。登入後可以跨裝置同步、加入讀書房。</p>
          <Button className="w-full" variant="secondary" disabled={isPending} onClick={() => void signIn.social({ provider: "google" })}>
            用 Google 登入
          </Button>
          <Button className="w-full" variant="secondary" disabled={isPending} onClick={() => void signIn.social({ provider: "github" })}>
            用 GitHub 登入
          </Button>
        </div>
      )}
      <H>關於</H>
      <div className="space-y-1.5 text-xs leading-relaxed text-white/55">
        <p>窩 Nook 是免費的線上自習空間，沒有廣告。</p>
        {SPRITE_SCENES.map((s) => (
          <p key={s.id}>
            場景「{s.name}」：
            <a className="underline decoration-white/30 underline-offset-2 hover:text-white" href={s.credit.url} target="_blank" rel="noreferrer">
              {s.credit.title}
            </a>
            ，{s.credit.author}，{s.credit.license}
          </p>
        ))}
        <p>電台：Lofi Girl（YouTube 嵌入）</p>
      </div>
    </>
  );
}
