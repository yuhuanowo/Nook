"use client";

import { Button, SegmentedSelect } from "@yuhuanowo/yunui";
import { SettingRow } from "@yuhuanowo/yunui/patterns";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useWidgets, type WidgetShow } from "./store";
import { WIDGETS } from "./widgets";

const OPTIONS: { value: WidgetShow; label: string }[] = [
  { value: "off", label: "關" },
  { value: "ambient", label: "氛圍模式" },
  { value: "always", label: "常駐" },
];

/** 設定 → 小工具: which widgets show, and when. */
export function WidgetsPane() {
  const show = useWidgets((s) => s.show);
  const moved = useWidgets((s) => Object.values(s.pos).some(Boolean));
  const mode = useRoomPrefs((s) => s.mode);
  return (
    <>
      {WIDGETS.map((w) => (
        <SettingRow
          key={w.id}
          title={w.name}
          description={w.desc}
          className="max-sm:flex-col max-sm:items-start max-sm:gap-2"
          control={<SegmentedSelect options={OPTIONS} value={show[w.id]} onChange={(v) => useWidgets.getState().setShow(w.id, v as WidgetShow)} />}
        />
      ))}
      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <Button
          size="sm"
          onClick={() => {
            useRoomUi.getState().setSettings(false);
            useWidgets.getState().setEditing(true);
          }}
        >
          編輯小工具
        </Button>
        <Button size="sm" variant="secondary" disabled={!moved} onClick={() => useWidgets.getState().resetPositions()}>
          重新排列
        </Button>
        {mode !== "ambient" && (
          <Button size="sm" variant="ghost" onClick={() => useRoomPrefs.getState().set({ mode: "ambient" })}>
            切到氛圍模式看看
          </Button>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">像 iPad 主畫面：長按小工具或按「編輯小工具」進入編輯，可以拖曳排列（其他的會讓位）、加入、移除；右鍵換小／中／大。鍵盤：Tab 到小工具，空白鍵拿起，方向鍵一次移一格。</p>
    </>
  );
}
