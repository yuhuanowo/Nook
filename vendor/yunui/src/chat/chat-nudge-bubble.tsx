"use client";

import * as React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../lib/cn";
import { Badge, Button } from "../primitives";
import { ChatMessage } from "./chat-message";

export interface ChatNudgeAction {
  label: string;
  onClick: () => void;
}

export type ChatNudgeAnchor = HTMLElement | DOMRect | { x: number; y: number } | null | undefined;

export interface ChatNudgeBubbleProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children" | "style" | "onReset"> {
  /** What it noticed ("Focus session ended"): a small line above the words, or a badge inline. */
  label?: React.ReactNode;
  /** What the assistant says. */
  text: React.ReactNode;
  /** One suggested action. */
  action?: ChatNudgeAction;
  /** Reply: shown as a button, and the text itself is tappable (bubble). Omit to hide both. */
  onReply?: () => void;
  /** Close it. Shown as a close button on the bubble. */
  onDismiss?: () => void;
  /**
   * `bubble` floats by `anchor` (a dock icon) with an arrow, over everything; `inline` is a
   * card inside the conversation thread.
   * @defaultValue "bubble"
   */
  variant?: "bubble" | "inline";
  /** What the bubble points at: an element, a rect, or a point. Without one it sits at the bottom-left of the window. */
  anchor?: ChatNudgeAnchor;
  /** Which side of the anchor. `auto` picks above unless there is no room. @defaultValue "auto" */
  placement?: "top" | "bottom" | "auto";
  /** Call `onDismiss` after this many milliseconds (the words stay wherever the host keeps them). */
  autoDismissMs?: number;
  labels?: {
    /** Accessible name of the close button. Default "Dismiss". */
    dismiss?: string;
    /** The reply button. Default "Reply". */
    reply?: string;
  };
  className?: string;
}

const GAP = 12;
const MARGIN = 16;

function rectOf(anchor: ChatNudgeAnchor): { left: number; right: number; top: number; bottom: number } | null {
  if (!anchor) return null;
  if (typeof (anchor as { x?: unknown }).x === "number" && !("getBoundingClientRect" in anchor) && !("width" in anchor)) {
    const p = anchor as { x: number; y: number };
    return { left: p.x, right: p.x, top: p.y, bottom: p.y };
  }
  const r = "getBoundingClientRect" in anchor ? anchor.getBoundingClientRect() : (anchor as DOMRect);
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
}

/**
 * The assistant speaking up on its own. As a `bubble` it floats beside the thing it
 * belongs to (a dock icon) with an arrow, like someone next to you rather than a
 * banner; as an `inline` card it sits in the thread. Presentational: the host
 * decides when it shows, what the buttons do, and where the words are kept.
 */
export function ChatNudgeBubble({ label, text, action, onReply, onDismiss, variant = "bubble", anchor, placement = "auto", autoDismissMs, labels, className, ...rest }: ChatNudgeBubbleProps) {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (!autoDismissMs) return;
    const t = setTimeout(() => dismissRef.current?.(), autoDismissMs);
    return () => clearTimeout(t);
  }, [autoDismissMs, text]);

  const actionButton = action ? (
    <Button size="sm" variant={variant === "bubble" ? "primary" : "secondary"} className="h-7 px-2.5 text-xs" onClick={action.onClick}>
      {action.label}
    </Button>
  ) : null;

  if (variant === "inline") {
    return (
      <ChatMessage
        role="system"
        variant="note"
        className={className}
        badges={label ? <Badge variant="outline">{label}</Badge> : undefined}
        actions={
          actionButton || onReply ? (
            <>
              {actionButton}
              {onReply && (
                <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={onReply}>
                  {labels?.reply ?? "Reply"}
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {text}
      </ChatMessage>
    );
  }
  return (
    <BubbleBody
      label={label}
      text={text}
      actionButton={actionButton}
      onReply={onReply}
      onDismiss={onDismiss}
      anchor={anchor}
      placement={placement}
      labels={labels}
      className={className}
      rest={rest}
    />
  );
}

function BubbleBody({
  label,
  text,
  actionButton,
  onReply,
  onDismiss,
  anchor,
  placement,
  labels,
  className,
  rest,
}: Pick<ChatNudgeBubbleProps, "label" | "text" | "onReply" | "onDismiss" | "anchor" | "labels" | "className"> & { rest: React.HTMLAttributes<HTMLDivElement>; actionButton: React.ReactNode; placement: NonNullable<ChatNudgeBubbleProps["placement"]> }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; arrowLeft: number; side: "top" | "bottom" } | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useLayoutEffect(() => {
    if (!mounted) return;
    const place = () => {
      const el = box.current;
      if (!el) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const a = rectOf(anchor) ?? { left: MARGIN, right: MARGIN + 40, top: innerHeight - 80, bottom: innerHeight - 40 };
      const cx = (a.left + a.right) / 2;
      const left = Math.min(Math.max(MARGIN, cx - 30), Math.max(MARGIN, innerWidth - w - MARGIN));
      const roomAbove = a.top - GAP - h >= MARGIN;
      const side = placement === "top" ? "top" : placement === "bottom" ? "bottom" : roomAbove ? "top" : "bottom";
      const top = side === "top" ? a.top - GAP - h : a.bottom + GAP;
      setPos({ left, top: Math.max(MARGIN, top), arrowLeft: Math.min(Math.max(14, cx - left), w - 14), side });
    };
    place();
    addEventListener("resize", place);
    const ro = typeof ResizeObserver !== "undefined" && box.current ? new ResizeObserver(place) : null;
    if (ro && box.current) ro.observe(box.current);
    return () => {
      removeEventListener("resize", place);
      ro?.disconnect();
    };
  }, [mounted, anchor, placement, text, label]);

  if (!mounted) return null;
  const body = (
    <div
      {...rest}
      ref={box}
      role="status"
      aria-live="polite"
      data-yunui="chat-nudge-bubble"
      data-side={pos?.side}
      className={cn("fixed z-50 w-[min(300px,calc(100vw-32px))]", !pos && "invisible", className)}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0 }}
    >
      <div className="relative rounded-2xl border border-border bg-popover/90 p-3 text-[13px] text-popover-foreground shadow-lg shadow-black/5 backdrop-blur-2xl">
        <div className="mb-1 flex min-h-5 items-center justify-between gap-2">
          <span className="truncate text-[11px] font-medium text-muted-foreground">{label}</span>
          {onDismiss && (
            <button
              type="button"
              aria-label={labels?.dismiss ?? "Dismiss"}
              onClick={onDismiss}
              className="-m-1 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          )}
        </div>
        {onReply ? (
          <button type="button" className="block w-full rounded-sm text-left leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50" onClick={onReply}>
            {text}
          </button>
        ) : (
          <p className="leading-relaxed">{text}</p>
        )}
        {(actionButton || onReply) && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {actionButton}
            {onReply && (
              <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={onReply}>
                {labels?.reply ?? "Reply"}
              </Button>
            )}
          </div>
        )}
        <span
          aria-hidden
          data-arrow
          className={cn("absolute size-3 -translate-x-1/2 rotate-45 border-border bg-popover/90", pos?.side === "bottom" ? "-top-[7px] border-l border-t" : "-bottom-[7px] border-b border-r")}
          style={{ left: pos?.arrowLeft ?? 0 }}
        />
      </div>
    </div>
  );
  return createPortal(body, document.body);
}
