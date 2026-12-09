"use client";

import { Button, SegmentedSelect } from "@yuhuanowo/yunui";
import { SettingRow } from "@yuhuanowo/yunui/patterns";
import { useRoomPrefs } from "@/features/room/store";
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
          control={<SegmentedSelect options={OPTIONS} value={show[w.id]} onChange={(v) => useWidgets.getState().setShow(w.id, v as WidgetShow)} />}
        />
      ))}
      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <Button size="sm" variant="secondary" disabled={!moved} onClick={() => useWidgets.getState().resetPositions()}>
          重新排列
        </Button>
        {mode !== "ambient" && (
          <Button size="sm" variant="ghost" onClick={() => useRoomPrefs.getState().set({ mode: "ambient" })}>
            切到氛圍模式看看
          </Button>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">小工具排在格子上：拖曳時會顯示格線，放開就吸到最近的格子；放到別的小工具上，它會讓到旁邊的空格。鍵盤：Tab 到上方把手，空白鍵拿起，方向鍵一次移一格。雙擊放回預設位置。</p>
    </>
  );
}
