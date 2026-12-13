"use client";

import { useEffect, useState } from "react";
import { toast } from "@yuhuanowo/yunui";
import { ChatNudgeBubble } from "@yuhuanowo/yunui/chat";
import { useRoomUi } from "@/features/room/store";
import { useChat } from "./chat";
import { runCommand } from "./local-router";

/** When the companion speaks up: a small bubble by its dock icon, like someone beside you, not a banner. */
export function NudgeBubble() {
  const bubble = useChat((s) => s.bubble);
  const open = useRoomUi((s) => s.panel === "companion");
  useEffect(() => {
    if (open && bubble) useChat.getState().set({ bubble: null });
  }, [open, bubble]);
  // anchored to the companion's dock icon, but drawn over everything (the dock may be faded out while idle)
  const [icon, setIcon] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setIcon(bubble ? document.querySelector<HTMLElement>('[aria-controls="nook-companion"]') : null);
  }, [bubble]);
  if (!bubble || open) return null;
  const dismiss = () => useChat.getState().set({ bubble: null });
  const reply = () => useRoomUi.getState().openPanel("companion");
  return (
    <ChatNudgeBubble
      data-nudge
      className="nook-nudge"
      label={bubble.label}
      text={bubble.text}
      anchor={icon}
      placement="top"
      // it fades after a while (the words stay in the thread)
      autoDismissMs={45_000}
      onDismiss={dismiss}
      onReply={reply}
      action={
        bubble.action
          ? {
              label: bubble.action.label,
              onClick: async () => {
                const done = await runCommand(bubble.action!.command);
                dismiss();
                if (done) toast.success(done);
              },
            }
          : undefined
      }
      labels={{ dismiss: "收起", reply: "回覆" }}
    />
  );
}
