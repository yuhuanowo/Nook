"use client";

import { useState } from "react";
import { AlarmClock, Bell, Pause, Pin as PinIcon, Play, Plus, Trash2, X } from "lucide-react";
import { Button, IconButton, Input, Label, NumberInput, SegmentedSelect, Switch, Tag, cn, toast } from "@yuhuanowo/yunui";
import { formatMs } from "@/features/timer/store";
import { hhmm } from "@/features/room/copy";
import { useRoomPrefs } from "@/features/room/store";
import { describeNext, nextOccurrence } from "./due";
import { useAlarms, type Alarm } from "./store";
import { useCountdownLeft } from "./useCountdown";

const H = ({ children }: { children: React.ReactNode }) => <Label className="mt-7 mb-2 block first:mt-0">{children}</Label>;
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const QUICK = [5, 10, 15, 25, 45, 60];

export function daysText(days: number[]) {
  if (days.length === 0) return "只響一次";
  if (days.length === 7) return "每天";
  const s = [...days].sort().join("");
  if (s === "12345") return "平日";
  if (s === "06") return "週末";
  return days
    .slice()
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map((d) => `週${WEEK[d]}`)
    .join("、");
}

/** 計時、鬧鐘、提醒、釘選 — RelaxingClock's tools, in one place. */
export function AlarmsPane() {
  return (
    <>
      <CountdownBlock />
      <H>鬧鐘與提醒</H>
      <AlarmList />
      <NewAlarm />
      <NotifyPermission />
      <H>釘在畫面上</H>
      <Pins />
    </>
  );
}

function CountdownBlock() {
  const c = useAlarms((s) => s.countdown);
  const left = useCountdownLeft();
  const [custom, setCustom] = useState(20);
  const s = useAlarms.getState();
  if (c && (c.endsAt || c.left)) {
    const running = c.endsAt !== null;
    return (
      <>
        <H>倒數</H>
        <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-3">
          <span className="text-3xl font-semibold tabular-nums">{formatMs(left)}</span>
          <span className="flex-1 text-xs text-muted-foreground">共 {Math.round(c.total / 60_000)} 分，會顯示在時鐘下方</span>
          <IconButton label={running ? "暫停倒數" : "繼續倒數"} icon={running ? <Pause /> : <Play />} onClick={running ? s.pauseCountdown : s.resumeCountdown} />
          <IconButton label="取消倒數" icon={<X />} onClick={s.clearCountdown} />
        </div>
      </>
    );
  }
  return (
    <>
      <H>倒數</H>
      <div className="flex flex-wrap items-center gap-2">
        {QUICK.map((m) => (
          <Button key={m} size="sm" variant="secondary" onClick={() => s.startCountdown(m)}>
            {m} 分
          </Button>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <NumberInput value={custom} min={1} max={600} onChange={setCustom} aria-label="自訂倒數分鐘" className="w-32" />
        <Button size="sm" variant="primary" onClick={() => s.startCountdown(custom)}>
          <Play className="size-3.5" />
          開始
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">跟番茄鐘分開：煮泡麵、洗衣服、等人都可以。時間到會在畫面上響。</p>
    </>
  );
}

function AlarmList() {
  const all = useAlarms((s) => s.alarms);
  const alarms = all.filter((a) => !a.id.startsWith("snooze-"));
  const hour12 = useRoomPrefs((s) => s.hour12);
  const [now] = useState(() => Date.now());
  const s = useAlarms.getState();
  if (alarms.length === 0) return <p className="mb-3 text-sm text-muted-foreground">還沒有。下面加一個：起床鬧鐘、或「17:00 去吃飯」這種提醒。</p>;
  return (
    <ul className="mb-3 divide-y divide-border rounded-xl border border-border">
      {alarms
        .slice()
        .sort((a, b) => a.time.localeCompare(b.time))
        .map((a) => {
          const next = nextOccurrence(a, now);
          return (
            <li key={a.id} className={cn("flex items-center gap-3 py-2.5 pr-2 pl-4", !a.on && "opacity-55")}>
              {a.kind === "alarm" ? <AlarmClock className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <Bell className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2">
                  <span className="text-xl font-semibold tabular-nums">{hhmm(timeToday(a.time), hour12)}</span>
                  <span className="truncate text-sm">{a.label || (a.kind === "alarm" ? "鬧鐘" : "提醒")}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {daysText(a.days)}
                  {a.on && next ? `，下次 ${describeNext(next, now, (d) => hhmm(d.getTime(), hour12))}` : ""}
                </p>
              </div>
              <Switch label={`${a.label || a.time} 開關`} checked={a.on} onCheckedChange={(v) => s.updateAlarm(a.id, { on: v })} />
              <IconButton label={`刪除 ${a.label || a.time}`} icon={<Trash2 />} onClick={() => s.removeAlarm(a.id)} />
            </li>
          );
        })}
    </ul>
  );
}

function timeToday(t: string) {
  const [h, m] = t.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

function NewAlarm() {
  const [time, setTime] = useState("07:30");
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<Alarm["kind"]>("alarm");
  const [days, setDays] = useState<number[]>([]);
  const toggle = (d: number) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));
  return (
    <form
      className="space-y-3 rounded-xl border border-dashed border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\d{2}:\d{2}$/.test(time)) return;
        useAlarms.getState().addAlarm({ time, label: label.trim(), kind, days });
        setLabel("");
        toast.success(kind === "alarm" ? "已加鬧鐘" : "已加提醒", `${time}，${daysText(days)}`);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="時間" className="w-40 tabular-nums" required />
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={kind === "alarm" ? "名稱（起床、上課…）" : "要提醒什麼"} aria-label="名稱" className="min-w-40 flex-1" maxLength={60} />
        <SegmentedSelect
          options={[
            { value: "alarm", label: "鬧鐘" },
            { value: "reminder", label: "提醒" },
          ]}
          value={kind}
          onChange={(v) => setKind(v as Alarm["kind"])}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <Button key={d} type="button" size="sm" variant={days.includes(d) ? "primary" : "ghost"} aria-pressed={days.includes(d)} onClick={() => toggle(d)} className="w-9 px-0">
            {WEEK[d]}
          </Button>
        ))}
        <span className="ml-2 text-xs text-muted-foreground">{daysText(days)}</span>
        <Button type="submit" size="sm" variant="secondary" className="ml-auto">
          <Plus className="size-3.5" />
          加入
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{kind === "alarm" ? "鬧鐘會蓋滿畫面、輕輕響到你按掉，可以再睡 5 分鐘。" : "提醒只跳一則通知、響一聲。"}關掉分頁時響過的，回來會告訴你。</p>
    </form>
  );
}

function NotifyPermission() {
  const [perm, setPerm] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  if (perm !== "default") return null;
  return (
    <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3 text-sm">
      <span className="text-muted-foreground">分頁在背景時也想收到？允許通知。</span>
      <Button size="sm" variant="secondary" onClick={async () => setPerm(await Notification.requestPermission())}>
        允許通知
      </Button>
    </div>
  );
}

function Pins() {
  const pins = useAlarms((s) => s.pins);
  const [text, setText] = useState("");
  const s = useAlarms.getState();
  return (
    <>
      {pins.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {pins.map((p) => (
            <Tag key={p.id} onRemove={() => s.removePin(p.id)} removeLabel={`拿掉「${p.text}」`}>
              {p.text}
            </Tag>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          s.addPin(text);
          setText("");
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="一句話，一直顯示在時鐘上方（最多 5 則）" aria-label="釘選的話" maxLength={140} />
        <Button type="submit" variant="secondary" disabled={!text.trim()}>
          <PinIcon className="size-4" />
          釘上
        </Button>
      </form>
    </>
  );
}
