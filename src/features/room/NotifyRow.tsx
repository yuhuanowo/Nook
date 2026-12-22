"use client";

import { useState } from "react";
import { Button } from "@yuhuanowo/yunui";
import { SettingRow } from "@yuhuanowo/yunui/patterns";
import { useTranslations } from "next-intl";

type Perm = NotificationPermission | "unsupported";
const read = (): Perm => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

/**
 * The one place notifications are switched on: timer endings, alarms and
 * reminders all use it. Browsers only let a page ask once; after a "no" the
 * site settings in the address bar are the way back, so say that.
 */
export function NotifyRow() {
  const [perm, setPerm] = useState<Perm>(read);
  const t = useTranslations("room");
  return (
    <SettingRow
      stack={false}
      title={t("notify.title")}
      description={t(`notify.${perm}`)}
      control={
        perm === "default" ? (
          <Button size="sm" variant="secondary" onClick={async () => setPerm(await Notification.requestPermission())}>
            {t("notify.allow")}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">{perm === "granted" ? t("notify.on") : perm === "denied" ? t("notify.blocked") : t("notify.none")}</span>
        )
      }
    />
  );
}
