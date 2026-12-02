"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUi } from "../store";
import { listCommands } from "./registry";

export function ShortcutsSheet() {
  const open = useUi((s) => s.helpOpen);
  const setOpen = useUi((s) => s.setHelp);
  const rows = listCommands().filter((c) => c.shortcut);
  const extra = [
    { id: "k", title: "指令面板", shortcut: "Ctrl/⌘ + K" },
    { id: "sp", title: "指令面板（替代）", shortcut: "Ctrl + Space" },
  ];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>快速鍵</DialogTitle>
          <DialogDescription>在輸入框內打字時不會觸發。</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-1">
          {[...rows, ...extra].map((c) => (
            <li key={c.id} className="flex min-h-9 items-center justify-between gap-4 text-sm">
              <span>{c.title}</span>
              <kbd className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-xs">{c.shortcut}</kbd>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
