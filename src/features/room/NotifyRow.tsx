"use client";

import { useState } from "react";
import { Button } from "@yuhuanowo/yunui";
import { SettingRow } from "@yuhuanowo/yunui/patterns";

type Perm = NotificationPermission | "unsupported";
const read = (): Perm => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

/**
 * The one place notifications are switched on: timer endings, alarms and
 * reminders all use it. Browsers only let a page ask once; after a "no" the
 * site settings in the address bar are the way back, so say that.
 */
export function NotifyRow() {
  const [perm, setPerm] = useState<Perm>(read);
  const text: Record<Perm, string> = {
    granted: "已允許：分頁在背景時，計時結束、鬧鐘和提醒會跳通知。",
    default: "分頁在背景時，計時結束、鬧鐘和提醒要靠通知才看得到。",
    denied: "被擋了：點網址列左邊的圖示 → 通知 → 允許，再重新整理。",
    unsupported: "這個瀏覽器不支援通知（iPhone 要先加到主畫面）。",
  };
  return (
    <SettingRow
      title="通知"
      description={text[perm]}
      control={
        perm === "default" ? (
          <Button size="sm" variant="secondary" onClick={async () => setPerm(await Notification.requestPermission())}>
            允許通知
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">{perm === "granted" ? "開著" : perm === "denied" ? "被擋" : "不支援"}</span>
        )
      }
    />
  );
}
