"use client";

import { Badge, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@yuhuanowo/yunui";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { useCached, writeCache } from "@/lib/cache";

/** 設定 → 帳號 → 定時提醒: reminders the companion sends at times the student chose. All off until turned on. */

type Kind = "daily_review" | "weekly_plan" | "review_due";
interface Schedule {
  kind: Kind;
  enabled: boolean;
  time: string;
  weekday: number;
}
interface State {
  schedules: Schedule[];
  usesModel: Record<Kind, boolean>;
}

const KEY = "account.companion-reminders.v1";
const ROWS: Record<Kind, { title: string; on: string; off: string }> = {
  daily_review: { title: "每日回顧", on: "到了時間，夥伴用今天的數字（專注分鐘、完成的任務、該複習的錯題）寫兩三句回顧。", off: "每天固定時間，夥伴幫你回顧今天。" },
  weekly_plan: { title: "每週計畫檢查", on: "看讀書計畫的進度和這週每科讀了多少，問你要不要調整下週。", off: "每週一次，看看計畫跟上了沒。" },
  review_due: { title: "複習提醒", on: "錯題到了該複習的日子（1、3、7、14 天後）、或單字卡還不熟時提醒你。", off: "照遺忘曲線提醒你複習錯題和單字卡。" },
};
const DAYS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];

export function CompanionReminders() {
  const { value: s } = useCached<State>(KEY, () => fetch("/api/study/schedules").then((r) => (r.ok ? r.json() : undefined)));
  if (!s) return null;
  const save = async (kind: Kind, patch: Partial<Schedule>) => {
    writeCache(KEY, { ...s, schedules: s.schedules.map((x) => (x.kind === kind ? { ...x, ...patch } : x)) });
    const r = await fetch("/api/study/schedules", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, ...patch, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
    if (r.ok) writeCache(KEY, { ...s, schedules: (await r.json()).schedules });
  };
  return (
    <SettingsGroup title="定時提醒" footer="都是你打開才會有。標「用模型」的每次算一次用量（用 Nook 的額度時；用自己的金鑰則由你的帳號付），沒額度時只給數字不寫評語。">
      {s.schedules.map((x) => (
        <SettingRow
          key={x.kind}
          title={
            <span className="flex items-center gap-2">
              {ROWS[x.kind].title}
              <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal">
                {s.usesModel[x.kind] ? "用模型" : "不用模型"}
              </Badge>
            </span>
          }
          description={
            <>
              {x.enabled ? ROWS[x.kind].on : ROWS[x.kind].off}
              {/* when: on its own line under the text, so the row fits a phone */}
              {x.enabled && (
                <span className="mt-2 flex flex-wrap items-center gap-2">
                  {x.kind === "weekly_plan" && (
                    <Select value={String(x.weekday)} onValueChange={(v) => void save(x.kind, { weekday: Number(v) })}>
                      <SelectTrigger className="h-8 w-20" aria-label={`${ROWS[x.kind].title}：星期幾`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DAYS.map((d, i) => (
                          <SelectItem key={i} value={String(i)}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <Input
                    type="time"
                    value={x.time}
                    onChange={(e) => e.target.value && void save(x.kind, { time: e.target.value })}
                    aria-label={`${ROWS[x.kind].title}：時間`}
                    className="h-8 w-36 tabular-nums"
                  />
                </span>
              )}
            </>
          }
          control={<Switch label={`${ROWS[x.kind].title}：${x.enabled ? "開" : "關"}`} checked={x.enabled} onCheckedChange={(v) => void save(x.kind, { enabled: v })} />}
        />
      ))}
    </SettingsGroup>
  );
}
