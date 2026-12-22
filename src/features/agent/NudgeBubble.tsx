"use client";

import { Suspense, lazy, useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@yuhuanowo/yunui";
// the chat kit (~40 KB) is fetched when the companion first speaks up, not with the room
const ChatNudgeBubble = lazy(() => import("@yuhuanowo/yunui/chat").then((m) => ({ default: m.ChatNudgeBubble })));
import { useRoomUi } from "@/features/room/store";
import { useChat } from "./chat";
import { runCommand } from "./local-router";

/** When the companion speaks up: a small bubble by its dock icon, like someone beside you, not a banner. */
export function NudgeBubble() {
  const t = useTranslations("companion");
  const bubble = useChat((s) => s.bubble);
  const open = useRoomUi((s) => s.panel === "companion");
  useEffect(() => {
    if (open && bubble) useChat.getState().set({ bubble: null });
  }, [open, bubble]);
  if (!bubble || open) return null;
  // anchored to the companion's dock icon, but drawn over everything (the dock may be faded out while idle)
  const icon = document.querySelector<HTMLElement>('[aria-controls="nook-companion"]');
  const dismiss = () => useChat.getState().set({ bubble: null });
  const reply = () => useRoomUi.getState().openPanel("companion");
  return (
    <Suspense fallback={null}>
      <ChatNudgeBubble
        data-nudge
        className="nook-nudge"
        label={bubble.label}
        text={bubble.text}
        anchor={icon}
        placement="top"
        // what's playing sits right above the dock: its buttons stay free
        avoid=".nook-float"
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
        labels={{ dismiss: t("nudge.dismiss"), reply: t("nudge.reply") }}
      />
    </Suspense>
  );
}
