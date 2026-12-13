"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Kbd } from "@yuhuanowo/yunui";
import { useRoomUi } from "./store";
import { useTranslations } from "next-intl";

/** Every shortcut, grouped by what you're doing (RelaxingClock's "?" overview); words come from room › keys. */
export const SHORTCUT_GROUPS = [
  {
    id: "timer",
    keys: [
      ["space", "startPause"],
      ["1", "home"],
      ["2", "focus"],
      ["3", "ambient"],
      ["4", "desk"],
      ["← →", "styles"],
    ],
  },
  {
    id: "panels",
    keys: [
      ["T", "tasks"],
      ["L", "library"],
      ["S", "sounds"],
      ["M", "music"],
      ["G", "scenes"],
      ["R", "together"],
      ["A", "companion"],
    ],
  },
  {
    id: "other",
    keys: [
      ["W", "widgets"],
      ["X", "sound"],
      ["F", "fullscreen"],
      ["⌘ K", "palette"],
      [",", "settings"],
      ["?", "help"],
    ],
  },
] as const;

export function ShortcutsDialog() {
  const open = useRoomUi((s) => s.shortcuts);
  const t = useTranslations("room");
  return (
    <Dialog open={open} onOpenChange={(o) => useRoomUi.setState({ shortcuts: o })}>
      <DialogContent closeLabel={t("keys.close")} className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{t("keys.title")}</DialogTitle>
          <DialogDescription>{t("keys.desc")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((g) => (
            <section key={g.id} className={g.id === "other" ? "sm:col-span-2" : undefined}>
              <h3 className="mb-1.5 text-xs text-muted-foreground">{t(`keys.groups.${g.id}`)}</h3>
              <ul>
                {g.keys.map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between gap-3 border-b border-border py-2 text-sm last:border-0">
                    <span>{t(`keys.what.${v}`)}</span>
                    <span className="flex shrink-0 gap-1">
                      {(k === "space" ? t("keys.space") : k).split(" ").map((x) => (
                        <Kbd key={x}>{x}</Kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
