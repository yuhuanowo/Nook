"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Kbd } from "@yuhuanowo/yunui";
import { useRoomUi } from "./store";

/** Every shortcut, grouped by what you're doing (RelaxingClock's "?" overview). */
export const SHORTCUT_GROUPS: { title: string; keys: [string, string][] }[] = [
  {
    title: "計時",
    keys: [
      ["空白鍵", "開始或暫停"],
      ["1", "時鐘"],
      ["2", "專注"],
      ["3", "氛圍"],
      ["4", "主畫面"],
      ["← →", "換時鐘樣式"],
    ],
  },
  {
    title: "面板",
    keys: [
      ["T", "任務"],
      ["L", "資料夾"],
      ["S", "音景"],
      ["M", "音樂"],
      ["G", "場景"],
      ["R", "一起讀"],
      ["A", "讀書夥伴"],
    ],
  },
  {
    title: "其他",
    keys: [
      ["W", "編輯小工具"],
      ["X", "開關聲音"],
      ["F", "全螢幕"],
      ["⌘ K", "搜尋所有功能，或直接問夥伴"],
      [",", "設定"],
      ["?", "這個視窗"],
    ],
  },
];

export function ShortcutsDialog() {
  const open = useRoomUi((s) => s.shortcuts);
  return (
    <Dialog open={open} onOpenChange={(o) => useRoomUi.setState({ shortcuts: o })}>
      <DialogContent closeLabel="關閉" className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>快捷鍵</DialogTitle>
          <DialogDescription>在輸入框以外的地方都能用。</DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((g) => (
            <section key={g.title} className={g.title === "其他" ? "sm:col-span-2" : undefined}>
              <h3 className="mb-1.5 text-xs text-muted-foreground">{g.title}</h3>
              <ul>
                {g.keys.map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between gap-3 border-b border-border py-2 text-sm last:border-0">
                    <span>{v}</span>
                    <span className="flex shrink-0 gap-1">
                      {k.split(" ").map((x) => (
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
