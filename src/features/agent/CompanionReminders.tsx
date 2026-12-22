"use client";

import { useTranslations } from "next-intl";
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
/** weekday ids, Sunday first (the value is the index; the name comes from `companion.reminders.day.<id>`) */
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export function CompanionReminders() {
  const t = useTranslations("companion");
  const ts = t as unknown as (key: string, values?: Record<string, string | number>) => string;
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
    <SettingsGroup title={t("reminders.title")} footer={t("reminders.footer")}>
      {s.schedules.map((x) => (
        <SettingRow
          stack={false}
          key={x.kind}
          title={
            <span className="flex items-center gap-2">
              {ts(`reminders.${x.kind}.title`)}
              <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal">
                {s.usesModel[x.kind] ? t("reminders.usesModel") : t("reminders.noModel")}
              </Badge>
            </span>
          }
          description={
            <>
              {x.enabled ? ts(`reminders.${x.kind}.on`) : ts(`reminders.${x.kind}.off`)}
              {/* when: on its own line under the text, so the row fits a phone */}
              {x.enabled && (
                <span className="mt-2 flex flex-wrap items-center gap-2">
                  {x.kind === "weekly_plan" && (
                    <Select value={String(x.weekday)} onValueChange={(v) => void save(x.kind, { weekday: Number(v) })}>
                      <SelectTrigger className="h-8 w-20" aria-label={t("reminders.weekdayLabel", { title: ts(`reminders.${x.kind}.title`) })}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DAYS.map((d, i) => (
                          <SelectItem key={d} value={String(i)}>
                            {t(`reminders.day.${d}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <Input
                    type="time"
                    value={x.time}
                    onChange={(e) => e.target.value && void save(x.kind, { time: e.target.value })}
                    aria-label={t("reminders.timeLabel", { title: ts(`reminders.${x.kind}.title`) })}
                    className="h-8 w-36 tabular-nums"
                  />
                </span>
              )}
            </>
          }
          control={
            <Switch
              label={t("reminders.switch", { title: ts(`reminders.${x.kind}.title`), state: x.enabled ? t("reminders.on") : t("reminders.off") })}
              checked={x.enabled}
              onCheckedChange={(v) => void save(x.kind, { enabled: v })}
            />
          }
        />
      ))}
    </SettingsGroup>
  );
}
