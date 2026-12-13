"use client";

import { useState } from "react";
import { AlarmClock, Bell, Pause, Pin as PinIcon, Play, Plus, Trash2, X } from "lucide-react";
import { Button, IconButton, Input, NumberInput, SegmentedSelect, Switch, Tag, cn, toast } from "@yuhuanowo/yunui";
import { formatMs } from "@/features/timer/store";
import { hhmm } from "@/features/room/copy";
import { useRoomPrefs } from "@/features/room/store";
import { describeNext, nextOccurrence } from "./due";
import { useAlarms, type Alarm } from "./store";
import { useCountdownLeft } from "./useCountdown";
import { SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { NotifyRow } from "@/features/room/NotifyRow";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";

const WEEK_KEYS = ["d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const;
const QUICK = [5, 10, 15, 25, 45, 60];

export function daysText(days: number[]) {
  const tt = tr("alarms");
  if (days.length === 0) return tt("once");
  if (days.length === 7) return tt("everyday");
  const s = [...days].sort().join("");
  if (s === "12345") return tt("weekdays");
  if (s === "06") return tt("weekend");
  return days
    .slice()
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map((d) => tt("weekdayName", { w: tt(`week.${WEEK_KEYS[d]}`) }))
    .join(tt("joiner"));
}

/** 計時、鬧鐘、提醒、釘選 — RelaxingClock's tools, in one place. */
export function AlarmsPane() {
  const tt = useTranslations("alarms");
  return (
    <>
      <SettingsGroup title={tt("countdown")} footer={tt("countdownFooter")}>
        <CountdownBlock />
      </SettingsGroup>
      <SettingsGroup title={tt("alarmsTitle")} footer={tt("alarmsFooter")}>
        <AlarmList />
        <NewAlarm />
      </SettingsGroup>
      <SettingsGroup title={tt("notify")}>
        <NotifyRow />
      </SettingsGroup>
      <SettingsGroup title={tt("pinsTitle")} footer={tt("pinsFooter")}>
        <Pins />
      </SettingsGroup>
    </>
  );
}

function CountdownBlock() {
  const tt = useTranslations("alarms");
  const c = useAlarms((s) => s.countdown);
  const left = useCountdownLeft();
  const [custom, setCustom] = useState(20);
  const s = useAlarms.getState();
  if (c && (c.endsAt || c.left)) {
    const running = c.endsAt !== null;
    return (
      <>
        <div className="flex items-center gap-3 py-4">
          <span className="text-3xl font-semibold tabular-nums">{formatMs(left)}</span>
          <span className="flex-1 text-xs text-muted-foreground">{tt("countdownTotal", { n: Math.round(c.total / 60_000) })}</span>
          <IconButton label={running ? tt("pause") : tt("resume")} icon={running ? <Pause /> : <Play />} onClick={running ? s.pauseCountdown : s.resumeCountdown} />
          <IconButton label={tt("cancel")} icon={<X />} onClick={s.clearCountdown} />
        </div>
      </>
    );
  }
  return (
    <div className="py-4">
      {/* presets in one even row, then "your own" with its start button: tidy on a phone too */}
      <div className="grid grid-cols-6 gap-2">
        {QUICK.map((m) => (
          <Button key={m} size="sm" variant="secondary" onClick={() => s.startCountdown(m)} className="px-0">
            {tt("minutes", { n: m })}
          </Button>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-sm text-muted-foreground">{tt("custom")}</span>
        <NumberInput value={custom} min={1} max={600} onChange={setCustom} aria-label={tt("customLabel")} className="w-32" />
        <span className="text-sm text-muted-foreground">{tt("minuteUnit")}</span>
        <Button size="sm" variant="primary" onClick={() => s.startCountdown(custom)} className="ml-auto">
          <Play className="size-3.5" />
          {tt("start")}
        </Button>
      </div>
    </div>
  );
}

function AlarmList() {
  const tt = useTranslations("alarms");
  const all = useAlarms((s) => s.alarms);
  const alarms = all.filter((a) => !a.id.startsWith("snooze-"));
  const hour12 = useRoomPrefs((s) => s.hour12);
  const [now] = useState(() => Date.now());
  const s = useAlarms.getState();
  if (alarms.length === 0) return <p className="border-b border-border py-3 text-sm text-muted-foreground">{tt("empty")}</p>;
  return (
    <ul className="divide-y divide-border border-b border-border">
      {alarms
        .slice()
        .sort((a, b) => a.time.localeCompare(b.time))
        .map((a) => {
          const next = nextOccurrence(a, now);
          return (
            <li key={a.id} className={cn("flex items-center gap-3 py-2.5", !a.on && "opacity-55")}>
              {a.kind === "alarm" ? <AlarmClock className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <Bell className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2">
                  <span className="text-xl font-semibold tabular-nums">{hhmm(timeToday(a.time), hour12)}</span>
                  <span className="truncate text-sm">{a.label || (a.kind === "alarm" ? tt("alarmName") : tt("reminderName"))}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {daysText(a.days)}
                  {a.on && next ? tt("nextAt", { when: describeNext(next, now, (d) => hhmm(d.getTime(), hour12)) }) : ""}
                </p>
              </div>
              <Switch label={tt("toggleLabel", { name: a.label || a.time })} checked={a.on} onCheckedChange={(v) => s.updateAlarm(a.id, { on: v })} />
              <IconButton label={tt("deleteNamed", { name: a.label || a.time })} icon={<Trash2 />} onClick={() => s.removeAlarm(a.id)} />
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
  const tt = useTranslations("alarms");
  const [time, setTime] = useState("07:30");
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<Alarm["kind"]>("alarm");
  const [days, setDays] = useState<number[]>([]);
  const toggle = (d: number) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));
  return (
    <form
      className="space-y-3 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\d{2}:\d{2}$/.test(time)) return;
        useAlarms.getState().addAlarm({ time, label: label.trim(), kind, days });
        setLabel("");
        toast.success(kind === "alarm" ? tt("addedAlarm") : tt("addedReminder"), tt("addedDesc", { time, days: daysText(days) }));
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={tt("time")} className="w-40 tabular-nums" required />
        <div className="min-w-40 flex-1 max-sm:order-last max-sm:basis-full">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={kind === "alarm" ? tt("namePlaceholder") : tt("remindPlaceholder")}
            aria-label={tt("name")}
            className="w-full"
            maxLength={60}
          />
        </div>
        <SegmentedSelect
          options={[
            { value: "alarm", label: tt("kindAlarm") },
            { value: "reminder", label: tt("kindReminder") },
          ]}
          value={kind}
          onChange={(v) => setKind(v as Alarm["kind"])}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <Button key={d} type="button" size="sm" variant={days.includes(d) ? "primary" : "ghost"} aria-pressed={days.includes(d)} onClick={() => toggle(d)} className="w-9 px-0">
            {tt(`week.${WEEK_KEYS[d]}`)}
          </Button>
        ))}
        <span className="ml-2 text-xs text-muted-foreground">{daysText(days)}</span>
        <Button type="submit" size="sm" variant="secondary" className="ml-auto">
          <Plus className="size-3.5" />
          {tt("add")}
        </Button>
      </div>
    </form>
  );
}

function Pins() {
  const tt = useTranslations("alarms");
  const pins = useAlarms((s) => s.pins);
  const [text, setText] = useState("");
  const s = useAlarms.getState();
  return (
    <div className="py-4">
      {pins.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {pins.map((p) => (
            <Tag key={p.id} onRemove={() => s.removePin(p.id)} removeLabel={tt("removePin", { text: p.text })}>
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
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={tt("pinPlaceholder")} aria-label={tt("pinLabel")} maxLength={140} className="min-w-0 flex-1" />
        <Button type="submit" variant="secondary" disabled={!text.trim()}>
          <PinIcon className="size-4" />
          {tt("pin")}
        </Button>
      </form>
    </div>
  );
}
