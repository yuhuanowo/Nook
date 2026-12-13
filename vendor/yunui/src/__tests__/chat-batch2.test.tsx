import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentJobCard } from "../ai/agent-job-card";
import { ChatEmptyState } from "../chat/chat-empty-state";
import { ChatNudgeBubble } from "../chat/chat-nudge-bubble";
import { StreamingText } from "../chat/chat-streaming-text";

const steps = [
  { kind: "task" as const, id: "a", label: "Read page 1", status: "done" as const },
  { kind: "task" as const, id: "b", label: "Read page 2", status: "running" as const },
];

describe("AgentJobCard", () => {
  it("running: title, status line, progress, steps and a stop button", () => {
    const onCancel = vi.fn();
    render(<AgentJobCard title="Midterm pack" status="running" done={1} total={4} statusText="Working in the background" onCancel={onCancel} steps={steps} labels={{ cancel: "停止", progress: "進度" }} />);
    expect(screen.getByText("Midterm pack")).toBeInTheDocument();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("data-phase", "acting");
    expect(status).toHaveTextContent("Working in the background");
    expect(screen.getByRole("progressbar", { name: "進度" })).toBeInTheDocument();
    expect(screen.getByText("Read page 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /Step 2 of 4/ })).toBeInTheDocument();
  });

  it("done: no stop button or progress bar, steps collapsed, the result slot shown", () => {
    render(<AgentJobCard title="Pack" status="done" statusText="Ready" onCancel={() => {}} steps={steps} result={<span>the note</span>} />);
    expect(screen.getByRole("status")).toHaveAttribute("data-phase", "completed");
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByText("the note")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2 steps" })).toHaveAttribute("aria-expanded", "false");
  });

  it("failed and cancelled map to their own phase", () => {
    const { rerender } = render(<AgentJobCard title="J" status="failed" statusText="Could not finish" />);
    expect(screen.getByRole("status")).toHaveAttribute("data-phase", "failed");
    rerender(<AgentJobCard title="J" status="cancelled" statusText="Stopped" />);
    expect(screen.getByRole("status")).toHaveAttribute("data-phase", "cancelled");
  });

  it("compact has no card, no title, but keeps the title as its accessible name", () => {
    const { container } = render(<AgentJobCard compact title="notes.pdf" status="running" done={0} total={2} statusText="Reading" onCancel={() => {}} />);
    expect(screen.queryByText("notes.pdf")).not.toBeInTheDocument();
    expect(container.querySelector('[data-yunui="agent-job-card"]')).toHaveAttribute("aria-label", "notes.pdf");
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
  });
});

describe("ChatEmptyState", () => {
  it("greets, lists suggestions and reports the pick", () => {
    const onSuggest = vi.fn();
    render(<ChatEmptyState title="Good morning, Ann" subtitle="Exam in 3 days." suggestions={["Plan my week", "Quiz me"]} onSuggest={onSuggest} labels={{ suggestions: "Ways to start" }} />);
    expect(screen.getByText("Good morning, Ann")).toBeInTheDocument();
    expect(screen.getByText("Exam in 3 days.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Ways to start" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quiz me" }));
    expect(onSuggest).toHaveBeenCalledWith("Quiz me", 1);
  });

  it("takes the host's avatar, and has no group without suggestions", () => {
    render(<ChatEmptyState title="Hi" avatar={<span data-testid="mark" />} />);
    expect(screen.getByTestId("mark")).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("uses the same suggestion lines as StreamingText follow-ups", () => {
    const { container } = render(
      <>
        <ChatEmptyState title="Hi" suggestions={["A"]} />
        <StreamingText content={[{ text: "x" }]} followUps={["B"]} />
      </>,
    );
    const a = screen.getByRole("button", { name: "A" }).className;
    const b = screen.getByRole("button", { name: "B" }).className;
    expect(a).toBe(b);
    expect(container).toBeTruthy();
  });
});

describe("ChatNudgeBubble", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("bubble: portal with label, text, action, reply and dismiss", () => {
    const action = vi.fn();
    const reply = vi.fn();
    const dismiss = vi.fn();
    render(<ChatNudgeBubble label="Focus ended" text="Drink some water?" action={{ label: "Break 5 min", onClick: action }} onReply={reply} onDismiss={dismiss} labels={{ reply: "回覆", dismiss: "收起" }} />);
    const bubble = document.body.querySelector('[data-yunui="chat-nudge-bubble"]')!;
    expect(bubble).toHaveAttribute("role", "status");
    expect(bubble).toHaveTextContent("Focus ended");
    fireEvent.click(screen.getByRole("button", { name: "Break 5 min" }));
    expect(action).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "回覆" }));
    fireEvent.click(screen.getByRole("button", { name: "Drink some water?" }));
    expect(reply).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "收起" }));
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it("English defaults for dismiss and reply", () => {
    render(<ChatNudgeBubble text="Hi" onReply={() => {}} onDismiss={() => {}} />);
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reply" })).toBeInTheDocument();
  });

  it("anchors by an element and points the arrow at it", () => {
    const anchor = document.createElement("button");
    anchor.getBoundingClientRect = () => ({ left: 100, right: 140, top: 700, bottom: 740, width: 40, height: 40, x: 100, y: 700, toJSON() {} }) as DOMRect;
    document.body.appendChild(anchor);
    render(<ChatNudgeBubble text="Hi" anchor={anchor} placement="top" />);
    const bubble = document.body.querySelector<HTMLElement>('[data-yunui="chat-nudge-bubble"]')!;
    expect(bubble).toHaveAttribute("data-side", "top");
    expect(bubble.querySelector("[data-arrow]")).not.toBeNull();
  });

  it("autoDismissMs calls onDismiss once", () => {
    const dismiss = vi.fn();
    render(<ChatNudgeBubble text="Hi" onDismiss={dismiss} autoDismissMs={5000} />);
    act(() => void vi.advanceTimersByTime(4900));
    expect(dismiss).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(200));
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it("inline is a card in the thread, not a portal", () => {
    const { container } = render(<ChatNudgeBubble variant="inline" label="First open" text="Ready for a session?" action={{ label: "Start 25", onClick: () => {} }} />);
    expect(container.querySelector('[data-variant="note"]')).not.toBeNull();
    expect(screen.getByText("First open")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start 25" })).toBeInTheDocument();
    expect(document.body.querySelector('[data-yunui="chat-nudge-bubble"]')).toBeNull();
  });
});
