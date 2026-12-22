"use client";

import { useEffect } from "react";
import { toast } from "@yuhuanowo/yunui";
import { tr } from "@/i18n/translator";
import { useRoomPrefs } from "@/features/room/store";
import { studyDay } from "@/lib/db/types";
import { todayFocusMinutes } from "./today";

const KEY = "nook.studyReminder";

/** Whether the reminder is due: past its time today, not said yet today, and the goal not reached. */
export function reminderDue(at: string | null, now: Date, minutes: number, goal: number, saidOn: string | null, today: string) {
  if (!at || saidOn === today || minutes >= goal) return false;
  const [h, m] = at.split(":").map(Number);
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
}

/**
 * The plain reminder (no model): at the hour set in 統計, if today's goal isn't reached, say so once — on the page
 * if it's in front, as a system notification if it isn't (and notifications are allowed). Once a study day, per
 * device.
 */
export function useStudyReminder() {
  useEffect(() => {
    const check = async () => {
      const { studyReminderAt: at, dailyGoalMin: goal } = useRoomPrefs.getState();
      if (!at) return;
      const now = new Date();
      const today = studyDay(now.getTime());
      const minutes = await todayFocusMinutes(now.getTime());
      if (!reminderDue(at, now, minutes, goal, localStorage.getItem(KEY), today)) return;
      localStorage.setItem(KEY, today);
      const t = tr("stats");
      const title = minutes < 1 ? t("reminder.none") : t("reminder.short", { left: Math.round(goal - minutes) });
      const body = t("reminder.body", { goal });
      if (document.visibilityState === "visible") toast.info(title, body);
      else if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification(title, { body, tag: KEY });
        } catch {
          /* some mobile browsers need a service worker */
        }
      } else localStorage.removeItem(KEY); // not seen: say it when the page is back in front
    };
    void check();
    const id = window.setInterval(() => void check(), 60_000);
    const vis = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
}
