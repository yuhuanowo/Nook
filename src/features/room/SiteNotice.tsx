"use client";

import { useEffect, useState } from "react";
import { Banner } from "@yuhuanowo/yunui/patterns";
import { useCached } from "@/lib/cache";
import { useBridge } from "@/engines/bridge/store";
import { useWidgets, type WidgetId } from "@/features/widgets/store";
import { useTranslations } from "next-intl";

interface SiteConfig {
  announcement: { text: string; tone: "info" | "warning" | "success" } | null;
  maintenance: string | null;
  defaultSceneId: string | null;
  defaultHomeWidgets: string[] | null;
}

// a brand-new visitor: nothing of the room saved yet (read before any store writes this visit)
const FIRST_VISIT = typeof localStorage !== "undefined" && !localStorage.getItem("nook-bridge") && !localStorage.getItem("nook-widgets") && !localStorage.getItem("nook.site.defaults");

/**
 * What /admin → 網站設定 says to everyone: a maintenance notice, an announcement (dismissable,
 * per text), and, once, the scene and 主畫面 widgets a new visitor starts with.
 */
export function SiteNotice() {
  const t = useTranslations("room");
  const { value } = useCached<SiteConfig>("site.config", () => fetch("/api/site-config").then((r) => (r.ok ? (r.json() as Promise<SiteConfig>) : undefined)), { every: 5 * 60_000 });
  const [dismissed, setDismissed] = useState<string | null>(() => (typeof localStorage === "undefined" ? null : localStorage.getItem("nook.site.dismissed")));

  useEffect(() => {
    if (!value || !FIRST_VISIT || localStorage.getItem("nook.site.defaults")) return;
    localStorage.setItem("nook.site.defaults", "1");
    if (value.defaultSceneId) useBridge.getState().setScene(value.defaultSceneId);
    if (value.defaultHomeWidgets?.length) {
      const w = useWidgets.getState();
      for (const k of [...w.boards.desk.ids]) w.remove("desk", k);
      for (const id of value.defaultHomeWidgets) w.add("desk", id as WidgetId);
    }
  }, [value]);

  const notice = value?.maintenance
    ? { key: `m:${value.maintenance}`, tone: "warning" as const, text: value.maintenance, title: t("notice.maintenance") }
    : value?.announcement
      ? { key: `a:${value.announcement.text}`, tone: value.announcement.tone, text: value.announcement.text, title: t("notice.announcement") }
      : null;
  if (!notice || dismissed === notice.key) return null;
  return (
    <div
      className="nook-ui pointer-events-auto absolute top-[calc(var(--edge)+52px)] left-1/2 z-40 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-xl bg-popover/90 shadow-lg backdrop-blur-2xl max-sm:top-[calc(env(safe-area-inset-top,0px)+64px)]"
      data-site-notice
    >
      <Banner
        tone={notice.tone === "warning" ? "warning" : notice.tone === "success" ? "success" : "info"}
        title={notice.title}
        description={notice.text}
        dismissible
        dismissLabel={t("notice.dismiss")}
        onDismiss={() => {
          localStorage.setItem("nook.site.dismissed", notice.key);
          setDismissed(notice.key);
        }}
      />
    </div>
  );
}
