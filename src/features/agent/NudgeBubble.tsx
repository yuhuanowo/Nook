"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button, IconButton, toast } from "@yuhuanowo/yunui";
import { useRoomUi } from "@/features/room/store";
import { useChat } from "./chat";
import { runCommand } from "./local-router";

/** When the companion speaks up: a small bubble by its dock icon, like someone beside you, not a banner. */
export function NudgeBubble() {
  const bubble = useChat((s) => s.bubble);
  const open = useRoomUi((s) => s.panel === "companion");
  // it fades after a while (the words stay in the thread)
  useEffect(() => {
    if (!bubble) return;
    const t = setTimeout(() => useChat.getState().set({ bubble: null }), 45_000);
    return () => clearTimeout(t);
  }, [bubble]);
  useEffect(() => {
    if (open && bubble) useChat.getState().set({ bubble: null });
  }, [open, bubble]);
  // anchored to the companion's dock icon, but drawn over everything (the dock may be faded out while idle)
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  useLayoutEffect(() => {
    if (!bubble) return;
    const place = () => {
      const icon = document.querySelector<HTMLElement>('[aria-controls="nook-companion"]');
      const r = icon?.getBoundingClientRect();
      setAt(r ? { left: r.left + r.width / 2, bottom: innerHeight - r.top + 12 } : { left: 24, bottom: 80 });
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [bubble]);
  if (!bubble || open || !at) return null;
  const dismiss = () => useChat.getState().set({ bubble: null });
  const left = Math.min(Math.max(16, at.left - 30), innerWidth - Math.min(300, innerWidth - 32) - 16);
  return createPortal(
    <div role="status" aria-live="polite" className="nook-nudge fixed w-[min(300px,calc(100vw-32px))]" style={{ left, bottom: at.bottom }} data-nudge>
      <div className="relative rounded-2xl border border-border bg-popover/90 p-3 text-[13px] text-popover-foreground shadow-lg backdrop-blur-2xl">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="truncate text-[11px] font-medium text-muted-foreground">{bubble.label}</span>
          <IconButton label="收起" icon={<X className="size-3.5" />} className="-m-1 p-1" onClick={dismiss} />
        </div>
        <button type="button" className="block w-full text-left leading-relaxed" onClick={() => useRoomUi.getState().openPanel("companion")}>
          {bubble.text}
        </button>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {bubble.action && (
            <Button
              size="sm"
              variant="primary"
              className="h-7 px-2.5 text-xs"
              onClick={async () => {
                const done = await runCommand(bubble.action!.command);
                dismiss();
                if (done) toast.success(done);
              }}
            >
              {bubble.action.label}
            </Button>
          )}
          <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={() => useRoomUi.getState().openPanel("companion")}>
            回覆
          </Button>
        </div>
        <span aria-hidden className="absolute -bottom-[7px] size-3 -translate-x-1/2 rotate-45 border-r border-b border-border bg-popover/90" style={{ left: at.left - left }} />
      </div>
    </div>,
    document.body,
  );
}
